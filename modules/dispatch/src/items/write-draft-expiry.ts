import invariant from 'tiny-invariant';
import { draftExpiredReason } from '../constants.ts';
import type { DispatchStore, StoreTransaction, StoredItem } from '../types.ts';
import { writeGoingCancels } from '../utils/write-going-cancels.ts';

export interface DraftExpiryInput {
  readonly store: DispatchStore;

  // the ids of the tries filed on the draft that expired
  readonly tries: readonly string[];

  // ms since the epoch
  readonly now: number;
}

// One store transaction: each open item of the draft's tries gets its going keys cancelled, then a
// hold with `draft expired` and no wanted run, stored at the change count the cancels leave, so a
// refresh already in flight writes nothing over it.
export function writeDraftExpiry(input: DraftExpiryInput): Promise<void> {
  const tries = new Set(input.tries);

  return input.store.withTransaction(async (transaction) => {
    const open = await transaction.readItems({ live: true });

    const expired = open.filter((item) => item.try !== null && tries.has(item.try));

    for (const item of expired) {
      await writeItemHold(transaction, item, input.now);
    }
  });
}

async function writeItemHold(
  transaction: StoreTransaction,
  item: StoredItem,
  now: number,
): Promise<void> {
  invariant(item.version.kind === 'pinned', `the try item ${item.key} runs on live`);

  const version = item.version.version;

  await writeGoingCancels(transaction, { item, version, by: 'draft-expired', now });

  const changes = await transaction.readChanges(item.key);
  const stored = await transaction.readEvaluation(item.key);
  const cause = await transaction.readCause(item.key);

  const trigger = stored?.trigger ?? cause;

  invariant(changes !== null && trigger !== null, `the try item ${item.key} counted no change`);

  await transaction.writeEvaluation({
    item: item.key,
    changes,
    evaluation: {
      version: stored?.version ?? version,
      flow: item.flow,
      trigger,
      verdict: { kind: 'hold', reason: draftExpiredReason, key: null },
      reads: stored?.reads ?? [],
      awaits: stored?.awaits ?? [],
      filings: await transaction.readFilings(item.key),
      faults: [],
    },
    waits: 'carried',
    wanted: [],
  });
}
