import {
  buildStartRequest,
  claimNext,
  collectRecipeRanWith,
  createEvaluationTimeouts,
  runAttemptTick,
  runForgets,
  runLateStartStop,
  runLostVersionReturn,
  runRefresh,
  shouldReturnLostVersion,
} from '@boxxy/dispatch';
import type { DispatchStore, StoredAttempt } from '@boxxy/dispatch';
import { describeThrown } from '@boxxy/engine';
import type { Evaluator, Version, Versions } from '@boxxy/engine';
import type { HostedAttempt, Reading, StartOutcome, StartRequest, WorkerPort } from '@boxxy/model';
import type { BackgroundWork, Clock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import type { HostedWorkers } from '../plugins/build-hosted-workers.ts';
import type { LiveVersion } from '../versions/create-live-version.ts';
import type { AwaitingFeed } from '../watch/create-awaiting-feed.ts';
import { WorkerLateError, createWorkerDeadline } from './create-worker-deadline.ts';

export interface DispatcherDependencies {
  readonly store: DispatchStore;
  readonly versions: Versions & Evaluator;
  readonly live: LiveVersion;
  readonly workers: HostedWorkers;
  readonly clock: Clock;

  // the watches of the items that await a message, which the pass hands what changed
  readonly awaiting: Pick<AwaitingFeed, 'runRead'>;

  // owns the writes that outlive a pass
  readonly background: Pick<BackgroundWork, 'run'>;

  // one line, for a failure the pass carries on past
  readonly log: (line: string) => void;
}

export interface Dispatcher {
  // Refreshes stale items, claims runs, ticks each open attempt, forgets the attempts of ended
  // items, then hands each watch the items that started or stopped awaiting a message. Run one
  // pass at a time, so each attempt gets one tick at a time.
  readonly runPass: () => Promise<void>;
}

// Dispatch's loop over the store. With no live version the pass refreshes and claims nothing, and
// leaves an attempt whose version the server has not loaded where it is. With one, it returns such
// an attempt. A forget needs no version.
export function createDispatcher(dependencies: DispatcherDependencies): Dispatcher {
  const versions = dependencies.versions;
  const findVersion = versions.find;

  // the evaluations in a row that ran out of time, which a restart forgets
  const timeouts = createEvaluationTimeouts();
  const forgets = createWorkerDeadline<'forgotten' | 'absent'>(dependencies.clock);

  // a late call that fails leaves the attempt for a later pass to call again
  const writeLateForgotten = async (
    call: Promise<'forgotten' | 'absent'>,
    attemptId: string,
  ): Promise<void> => {
    try {
      await call;
    } catch {
      return;
    }

    await dependencies.store.withTransaction((transaction) =>
      transaction.writeForgotten({ attemptId, at: dependencies.clock.now() }),
    );
  };

  // A late answer still counts, or a worker that always answers after the deadline would be called
  // again on every pass.
  const runForget = (port: WorkerPort, attempt: HostedAttempt): Promise<'forgotten' | 'absent'> =>
    forgets.run(
      attempt.attemptId,
      () => port.forget(attempt),
      (call) => {
        dependencies.background.run(
          `marking the late forget of the attempt ${attempt.attemptId}`,
          () => writeLateForgotten(call, attempt.attemptId),
        );
      },
    );

  const runClaims = async (live: Version): Promise<void> => {
    for (;;) {
      const claimed = await claimNext({
        store: dependencies.store,
        policy: { limits: live.manifest.limits, pools: live.manifest.pools },
        now: dependencies.clock.now(),
        readWorkerPlugin: (run) => {
          const worker = dependencies.workers.findWorker(run.ranWith.worker, run.ranWith.function);

          return worker === null
            ? null
            : {
                plugin: worker.plugin,
                settings: findVersion(run.version)?.manifest.pluginSettings ?? {},
              };
        },
      });

      if (claimed.kind === 'none') {
        return;
      }
    }
  };

  const stops = createWorkerDeadline<'stopped' | 'absent'>(dependencies.clock);

  // the newest stop failure logged for each attempt, so a stop that keeps failing logs once
  const loggedStopFailures = new Map<string, string>();

  const starts = createWorkerDeadline<StartOutcome>(dependencies.clock);
  const reads = createWorkerDeadline<Reading>(dependencies.clock);

  // A start past its deadline may still launch the work, so its outcome is unknown. Dispatch asks for
  // the start again under the same attempt id, and gets the late answer.
  const runStart = async (port: WorkerPort, request: StartRequest): Promise<StartOutcome> => {
    try {
      return await starts.run(
        request.attemptId,
        () => port.start(request),
        () => {
          dependencies.log(
            `the start of the attempt ${request.attemptId} has given no answer yet; dispatch goes on without it`,
          );
        },
      );
    } catch (error) {
      if (error instanceof WorkerLateError) {
        return { kind: 'unknown', reason: error.message };
      }

      throw error;
    }
  };

  const buildTimedPort = (port: WorkerPort): WorkerPort => ({
    start: (request) => runStart(port, request),
    read: (attempt) => reads.run(attempt.attemptId, () => port.read(attempt)),
    stop: (attempt) => stops.run(attempt.attemptId, () => port.stop(attempt)),
    forget: (attempt) => runForget(port, attempt),
  });

  const findTimedPort = (worker: string, runs: string | null): WorkerPort | null => {
    const port = dependencies.workers.findWorker(worker, runs)?.port;

    return port === undefined ? null : buildTimedPort(port);
  };

  // Runs after the ticks: an attempt still open takes its start's late answer in a tick, and one that
  // a tick ended never will. A stop that fails is tried again on the next pass.
  const runLateStarts = async (): Promise<void> => {
    for (const [attemptId, late] of starts.lateAnswers) {
      const stopped = await runLateStartStop({
        store: dependencies.store,
        attemptId,
        outcome: late.answer,
        findWorker: findTimedPort,
      });

      if (stopped.kind === 'waiting') {
        continue;
      }

      if (stopped.kind === 'failed') {
        if (loggedStopFailures.get(attemptId) !== stopped.failure) {
          dependencies.log(
            `the stop of the attempt ${attemptId} of ${stopped.item} failed: ${stopped.failure}`,
          );
        }

        loggedStopFailures.set(attemptId, stopped.failure);
        continue;
      }

      starts.removeLateAnswer(attemptId);
      loggedStopFailures.delete(attemptId);

      if (stopped.kind === 'stopped') {
        dependencies.log(
          `the attempt ${attemptId} of ${stopped.item} ended before its start answered; dispatch stopped what it started`,
        );
      }
    }
  };

  const runLostVersion = async (attempt: StoredAttempt): Promise<void> => {
    const returned = await runLostVersionReturn({
      store: dependencies.store,
      attempt,
      findWorker: findTimedPort,
      now: dependencies.clock.now(),
    });

    if (returned.state !== attempt.state) {
      loggedStopFailures.delete(attempt.attemptId);

      dependencies.log(
        `the attempt ${attempt.attemptId} of ${attempt.item} ended as ${returned.state}: the server no longer has the version ${attempt.version} that it started on`,
      );
    }

    if (
      returned.stopFailure !== null &&
      loggedStopFailures.get(attempt.attemptId) !== returned.stopFailure
    ) {
      dependencies.log(
        `the stop of the attempt ${attempt.attemptId} of ${attempt.item} failed: ${returned.stopFailure}`,
      );

      if (returned.state === attempt.state) {
        loggedStopFailures.set(attempt.attemptId, returned.stopFailure);
      }
    }
  };

  const runTick = async (attempt: StoredAttempt, live: Version | null): Promise<void> => {
    const version = findVersion(attempt.version);

    if (shouldReturnLostVersion({ liveLoaded: live !== null, versionLoaded: version !== null })) {
      await runLostVersion(attempt);

      return;
    }

    if (version === null) {
      return;
    }

    const recipe = version.manifest.recipes.find((candidate) => candidate.name === attempt.recipe);

    invariant(recipe, `the version ${version.hash} has no recipe ${attempt.recipe}`);

    const worker = dependencies.workers.findWorker(recipe.worker, recipe.runs);

    invariant(worker, `no plug-in hosts the worker ${recipe.worker}`);

    await runAttemptTick({
      store: dependencies.store,
      worker: buildTimedPort(worker.port),
      attempt,
      timeoutMinutes: recipe.timeoutMinutes,
      now: dependencies.clock.now(),
      plugin: worker.plugin,
      pluginSettings: version.manifest.pluginSettings,
      readStartRequest: async (started) => {
        const item = await dependencies.store.withTransaction((transaction) =>
          transaction.readItem(started.item),
        );

        invariant(item, `the attempt ${started.attemptId} names no stored item`);

        return buildStartRequest({ attempt: started, item, version });
      },
      parseOutcome: (settled, outcome, value) =>
        versions.parse({
          version: settled.version,
          kind: 'outcome',
          step: settled.step,
          outcome,
          value,
        }),
    });
  };

  // the newest failure logged for each step, so a step that keeps failing logs once
  const loggedFailures = new Map<string, string>();

  // A failed step is logged, and the pass goes on, so one item or attempt holds up no other.
  const runLogged = async (what: string, work: () => Promise<void>): Promise<void> => {
    try {
      await work();

      loggedFailures.delete(what);
    } catch (error) {
      const failure = describeThrown(error);

      if (loggedFailures.get(what) !== failure) {
        dependencies.log(`${what} failed: ${failure}`);
      }

      loggedFailures.set(what, failure);
    }
  };

  return {
    runPass: async () => {
      const live = dependencies.live.find();

      if (live !== null) {
        await runLogged('the refresh', async () => {
          await runRefresh({
            store: dependencies.store,
            evaluator: versions,
            live,
            findVersion,
            ranWith: collectRecipeRanWith,
            timeouts,
            now: dependencies.clock.now(),
            runItem: (key, work) => runLogged(`the refresh of the item ${key}`, work),
          });
        });

        await runLogged('the claim', () => runClaims(live));
      }

      const attempts = await dependencies.store.withTransaction((transaction) =>
        transaction.readOpenAttempts(),
      );

      for (const attempt of attempts) {
        await runLogged(`the tick of the attempt ${attempt.attemptId}`, () =>
          runTick(attempt, live),
        );
      }

      await runLogged('the stop of the late starts', runLateStarts);

      await runLogged('the forget', async () => {
        const failures = await runForgets({
          store: dependencies.store,
          findWorker: findTimedPort,
          now: dependencies.clock.now(),
        });

        for (const failure of failures) {
          dependencies.log(
            `the forget of the attempt ${failure.attemptId} of ${failure.item} failed: ${failure.failure}`,
          );
        }
      });

      await runLogged('the read of the awaiting items', () => dependencies.awaiting.runRead());
    },
  };
}
