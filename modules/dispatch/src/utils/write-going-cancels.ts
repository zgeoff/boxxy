import type { RunCancelled } from '@boxxy/model';
import type { StoreTransaction, StoredItem } from '../types.ts';
import { writeCancelEntry } from './write-cancel-entry.ts';

export interface GoingCancelsWrite {
  readonly item: StoredItem;

  // the hash of the version the item runs on
  readonly version: string;
  readonly by: RunCancelled['by'];

  // ms since the epoch
  readonly now: number;
}

// A `cancel` entry, with `run.cancelled`, for each of the item's keys with an attempt going that no
// earlier cancel stopped.
export async function writeGoingCancels(
  transaction: StoreTransaction,
  write: GoingCancelsWrite,
): Promise<void> {
  const item = write.item;

  const open = await transaction.readOpenAttempts(item.key);

  const going = new Map(
    open.filter((attempt) => !attempt.cancelled).map((attempt) => [attempt.key, attempt.step]),
  );

  for (const [key, step] of going) {
    await writeCancelEntry(transaction, {
      item: item.key,
      itemType: item.type,
      flow: item.flow,
      key,
      step,
      version: write.version,
      try: item.try !== null,
      by: write.by,
      now: write.now,
    });
  }
}
