import invariant from 'tiny-invariant';
import type { StoreTransaction, StoredItem } from '../types.ts';

export interface HoldWrite {
  readonly item: StoredItem;

  // the item's version, for an item with no stored evaluation
  readonly version: string;
  readonly reason: string;
}

// Holds the item with no wanted run, without evaluating its flow. The hold is stored at the item's
// newest change count, so a refresh already in flight writes nothing over it.
export async function writeHold(transaction: StoreTransaction, hold: HoldWrite): Promise<void> {
  const item = hold.item;

  const changes = await transaction.readChanges(item.key);
  const stored = await transaction.readEvaluation(item.key);
  const cause = await transaction.readCause(item.key);

  const trigger = stored?.trigger ?? cause;

  invariant(changes !== null && trigger !== null, `the item ${item.key} counted no change`);

  await transaction.writeEvaluation({
    item: item.key,
    changes,
    evaluation: {
      version: stored?.version ?? hold.version,
      flow: item.flow,
      trigger,
      verdict: { kind: 'hold', reason: hold.reason, key: null },
      reads: stored?.reads ?? [],
      awaits: stored?.awaits ?? [],
      filings: await transaction.readFilings(item.key),
      faults: [],
    },
    waits: 'carried',
    wanted: [],
  });
}
