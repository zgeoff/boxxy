import {
  buildStartRequest,
  claimNext,
  collectRecipeRanWith,
  createEvaluationTimeouts,
  runAttemptTick,
  runForgets,
  runLostVersionReturn,
  runRefresh,
  shouldReturnLostVersion,
} from '@boxxy/dispatch';
import type { DispatchStore, StoredAttempt } from '@boxxy/dispatch';
import { describeThrown } from '@boxxy/engine';
import type { Evaluator, Version, Versions } from '@boxxy/engine';
import type { HostedAttempt, WorkerPort } from '@boxxy/model';
import { ignoreRejection } from '@zgeoff/std';
import type { BackgroundWork, Clock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { forgetDeadlineMs, stopDeadlineMs } from '../constants.ts';
import type { HostedWorkers } from '../plugins/build-hosted-workers.ts';
import type { LiveVersion } from '../versions/create-live-version.ts';
import type { AwaitingFeed } from '../watch/create-awaiting-feed.ts';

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

  // the attempts whose forget has not answered yet, which a later pass does not call again
  const unansweredForgets = new Set<string>();

  const runUnansweredForget = async (
    port: WorkerPort,
    attempt: HostedAttempt,
  ): Promise<'forgotten' | 'absent'> => {
    unansweredForgets.add(attempt.attemptId);

    try {
      return await port.forget(attempt);
    } finally {
      unansweredForgets.delete(attempt.attemptId);
    }
  };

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

  const runForget = async (
    port: WorkerPort,
    attempt: HostedAttempt,
  ): Promise<'forgotten' | 'absent'> => {
    const late = new Error(`the worker gave no answer within ${forgetDeadlineMs / 1000} s`);

    if (unansweredForgets.has(attempt.attemptId)) {
      throw late;
    }

    let cancel: (() => void) | undefined;

    const deadline = new Promise<never>((_resolve, reject) => {
      cancel = dependencies.clock.schedule(() => {
        reject(late);
      }, forgetDeadlineMs);
    });

    const call = runUnansweredForget(port, attempt);

    try {
      return await Promise.race([call, deadline]);
    } catch (error) {
      // A late answer still counts, or a worker that always answers after the deadline would be
      // called again on every pass.
      if (error === late) {
        dependencies.background.run(
          `marking the late forget of the attempt ${attempt.attemptId}`,
          () => writeLateForgotten(call, attempt.attemptId),
        );
      }

      throw error;
    } finally {
      cancel?.();
    }
  };

  const runClaims = async (live: Version): Promise<void> => {
    for (;;) {
      const claimed = await claimNext({
        store: dependencies.store,
        policy: { limits: live.manifest.limits, pools: live.manifest.pools },
        now: dependencies.clock.now(),
        readWorkerPlugin: (run) => {
          const worker = dependencies.workers.findWorker(run.ranWith.worker, run.ranWith.function);

          invariant(worker, `no plug-in hosts the worker ${run.ranWith.worker}`);

          return {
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

  // the attempts whose stop has not answered yet, which a later pass does not ask again
  const unansweredStops = new Set<string>();

  // the attempts whose stop answered after its deadline, which the next pass returns without asking
  const lateStops = new Set<string>();

  // the newest stop failure logged for each attempt, so a stop that keeps failing logs once
  const loggedStopFailures = new Map<string, string>();

  const runUnansweredStop = async (
    port: WorkerPort,
    attempt: HostedAttempt,
  ): Promise<'stopped' | 'absent'> => {
    unansweredStops.add(attempt.attemptId);

    try {
      return await port.stop(attempt);
    } finally {
      unansweredStops.delete(attempt.attemptId);
    }
  };

  // a stop that fails late leaves the attempt for a later pass to ask again
  const runLateStop = async (call: Promise<unknown>, attemptId: string): Promise<void> => {
    try {
      await call;
    } catch {
      return;
    }

    lateStops.add(attemptId);
  };

  // A stop that never answers delays one pass by its deadline, and a later pass asks again only
  // once the first call has ended.
  const runStop = async (
    port: WorkerPort,
    attempt: HostedAttempt,
  ): Promise<'stopped' | 'absent'> => {
    const late = new Error(`the worker gave no answer within ${stopDeadlineMs / 1000} s`);

    if (lateStops.delete(attempt.attemptId)) {
      return 'stopped';
    }

    if (unansweredStops.has(attempt.attemptId)) {
      throw late;
    }

    let cancel: (() => void) | undefined;

    const deadline = new Promise<never>((_resolve, reject) => {
      cancel = dependencies.clock.schedule(() => {
        reject(late);
      }, stopDeadlineMs);
    });

    const call = runUnansweredStop(port, attempt);

    try {
      return await Promise.race([call, deadline]);
    } catch (error) {
      if (error === late) {
        ignoreRejection(
          runLateStop(call, attempt.attemptId),
          'a later pass asks again for a stop that fails late',
        );
      }

      throw error;
    } finally {
      cancel?.();
    }
  };

  const runLostVersion = async (attempt: StoredAttempt): Promise<void> => {
    const returned = await runLostVersionReturn({
      store: dependencies.store,
      attempt,
      findWorker: (worker, runs) => {
        const port = dependencies.workers.findWorker(worker, runs)?.port;

        return port === undefined ? null : { ...port, stop: (hosted) => runStop(port, hosted) };
      },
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
      worker: worker.port,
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

  // A failed step is logged, and the pass goes on, so one item or attempt holds up no other.
  const runLogged = async (what: string, work: () => Promise<void>): Promise<void> => {
    try {
      await work();
    } catch (error) {
      dependencies.log(`${what} failed: ${describeThrown(error)}`);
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

      await runLogged('the forget', async () => {
        const failures = await runForgets({
          store: dependencies.store,
          findWorker: (worker, runs) => {
            const port = dependencies.workers.findWorker(worker, runs)?.port;

            return port === undefined
              ? null
              : { ...port, forget: (attempt) => runForget(port, attempt) };
          },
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
