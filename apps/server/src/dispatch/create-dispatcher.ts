import {
  buildStartRequest,
  claimNext,
  collectRecipeRanWith,
  runAttemptTick,
  runRefresh,
} from '@boxxy/dispatch';
import type { DispatchStore, StoredAttempt } from '@boxxy/dispatch';
import { describeThrown } from '@boxxy/engine';
import type { Evaluator, Version, Versions } from '@boxxy/engine';
import type { Clock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import type { HostedWorkers } from '../plugins/build-hosted-workers.ts';
import type { LiveVersion } from '../versions/create-live-version.ts';

export interface DispatcherDependencies {
  readonly store: DispatchStore;
  readonly versions: Versions & Evaluator;
  readonly live: LiveVersion;
  readonly workers: HostedWorkers;

  // true once the draft the try was filed on has expired, so the refresh evaluates its items no more
  readonly isTryExpired: (tryID: string, nowMs: number) => boolean;
  readonly clock: Clock;

  // one line, for a failure the pass carries on past
  readonly log: (line: string) => void;
}

export interface Dispatcher {
  // Refreshes each stale item, claims every run a seat is free for, then moves each open attempt on
  // by one tick. Run one pass at a time, so each attempt gets one tick at a time.
  readonly runPass: () => Promise<void>;
}

// Dispatch's loop over the store. Versions live only in the server's memory, so after a restart
// the pass refreshes and claims nothing until a put makes a version live, and leaves an attempt
// whose version the server no longer keeps where it is.
export function createDispatcher(dependencies: DispatcherDependencies): Dispatcher {
  const versions = dependencies.versions;
  const findVersion = versions.find;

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

  const runTick = async (attempt: StoredAttempt): Promise<void> => {
    const version = findVersion(attempt.version);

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
          const now = dependencies.clock.now();

          await runRefresh({
            store: dependencies.store,
            evaluator: versions,
            live,
            findVersion: (hash, tryID) =>
              tryID !== null && dependencies.isTryExpired(tryID, now) ? null : findVersion(hash),
            ranWith: collectRecipeRanWith,
            now,
          });
        });

        await runLogged('the claim', () => runClaims(live));
      }

      const attempts = await dependencies.store.withTransaction((transaction) =>
        transaction.readOpenAttempts(),
      );

      for (const attempt of attempts) {
        await runLogged(`the tick of the attempt ${attempt.attemptId}`, () => runTick(attempt));
      }
    },
  };
}
