import type { DeploymentManifest } from '@boxxy/engine';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import type { DispatchStore, Policy, StoreTransaction, StoredWantedRun } from '../types.ts';
import { pickPluginSettings } from '../utils/pick-plugin-settings.ts';
import { writeHold } from '../utils/write-hold.ts';
import { buildAttemptClaimed } from './build-attempt-claimed.ts';
import { pickClaim } from './pick-claim.ts';

export interface WorkerPlugin {
  readonly plugin: string;

  // each plug-in's settings in the version's manifest, by plug-in name
  readonly settings: DeploymentManifest['pluginSettings'];
}

export interface ClaimNextInput {
  readonly store: DispatchStore;
  readonly policy: Policy;

  // ms since the epoch
  readonly now: number;

  // the plug-in that declares the run's worker, with the plug-in settings of the run's version; null
  // when the server hosts no such worker
  readonly readWorkerPlugin: (run: StoredWantedRun) => WorkerPlugin | null;
}

export type Claimed =
  | {
      readonly kind: 'claimed';
      readonly attemptId: string;
      readonly item: string;
      readonly key: string;
      readonly pool: string;
    }

  // the run's worker is not hosted, so its item holds
  | { readonly kind: 'held'; readonly item: string }
  | {
      readonly kind: 'none';

      // wanted runs that took no seat
      readonly waiting: number;
      readonly blocked: readonly { readonly limit: string; readonly waiting: number }[];
    };

// One store transaction: it reads the wanted runs and the seats held, and for the run it picks,
// writes the attempt and its seats, removes the wanted run, counts a change on the item and writes
// `attempt.claimed`, whose inputs hold the worker plug-in's settings as canonical JSON.
export function claimNext(input: ClaimNextInput): Promise<Claimed> {
  return input.store.withTransaction(async (transaction) => {
    const runs = await transaction.readWantedRuns();

    // looked for before the pick, or a full limit would hide a run that can never start
    const unhosted = runs.find((run) => !run.stale && input.readWorkerPlugin(run) === null);

    if (unhosted !== undefined) {
      return writeUnhostedHold(transaction, unhosted);
    }

    const pick = pickClaim({
      policy: input.policy,
      runs,
      seatCounts: await transaction.readSeatCounts(),
      backoffs: await transaction.readPoolBackoffs(),
      now: input.now,
    });

    return match(pick)
      .returnType<Promise<Claimed>>()
      .with({ kind: 'none' }, (none) => Promise.resolve(none))
      .with({ kind: 'claim' }, async (claim) => {
        const worker = input.readWorkerPlugin(claim.run);

        invariant(worker, `no plug-in hosts the worker ${claim.run.ranWith.worker}`);

        const attemptId = await transaction.writeClaim({
          run: claim.run,
          seats: claim.seats,
          claimedAt: input.now,
        });

        await transaction.writeFact({
          fact: buildAttemptClaimed({
            run: claim.run,
            attemptId,
            pool: claim.pool,
            seats: claim.seats,
            plugin: worker.plugin,
            pluginSettings: pickPluginSettings(worker.settings, worker.plugin),
          }),
          at: input.now,
        });

        return {
          kind: 'claimed',
          attemptId,
          item: claim.run.item,
          key: claim.run.key,
          pool: claim.pool,
        };
      })
      .exhaustive();
  });
}

// A server upgrade can drop the worker that a queued run names. The hold takes the item's runs out of
// the queue, so they hold up no other item's.
async function writeUnhostedHold(
  transaction: StoreTransaction,
  run: StoredWantedRun,
): Promise<Claimed> {
  const item = await transaction.readItem(run.item);

  invariant(item, `the wanted run ${run.key} names no stored item`);

  await writeHold(transaction, {
    item,
    version: run.version,
    reason: `no plug-in hosts the worker ${run.ranWith.worker}`,
  });

  return { kind: 'held', item: run.item };
}
