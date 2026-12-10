import type { RunCancelled } from '@boxxy/model';
import type { StoreTransaction } from '../types.ts';

export interface CancelEntryWrite {
  readonly item: string;
  readonly itemType: string;

  // the flow the item runs
  readonly flow: string;
  readonly key: string;

  // the step the key runs
  readonly step: string;

  // the hash of the version the item runs on
  readonly version: string;

  // true for an item on a draft
  readonly try: boolean;
  readonly by: RunCancelled['by'];

  // ms since the epoch
  readonly now: number;
}

// The one write of `run.cancelled`: the `cancel` entry, the removal of the key's wanted run, and the
// fact. An attempt going under the key is stopped by its next tick, and settles as `cancelled`.
export async function writeCancelEntry(
  transaction: StoreTransaction,
  write: CancelEntryWrite,
): Promise<void> {
  await transaction.writeFact({
    fact: {
      type: 'run.cancelled',
      item: write.item,
      version: write.version,
      try: write.try,
      run: { itemType: write.itemType, flow: write.flow, step: write.step, key: write.key },
      by: write.by,
    },
    at: write.now,
  });

  await transaction.writeHistoryEntry({
    kind: 'cancel',
    item: write.item,
    key: write.key,
    step: write.step,
  });

  await transaction.removeWantedRun(write.item, write.key);
}
