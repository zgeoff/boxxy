import type { StoreTransaction, StoredItem } from '../types.ts';
import { writeGoingCancels } from './write-going-cancels.ts';

export interface ItemEndedWrite {
  readonly item: StoredItem;
  readonly reason: string;

  // the value the flow ended with, or null
  readonly value: unknown;

  // the hash of the version the item runs on
  readonly version: string;

  // ms since the epoch
  readonly now: number;
}

// The one write of `item.ended`: the fact, the item's end, which removes its wanted runs and writes a
// `filed-item-ended` entry into each open item that filed it, and a `cancel` entry for each of its
// keys with an attempt going.
export async function writeItemEnded(
  transaction: StoreTransaction,
  write: ItemEndedWrite,
): Promise<void> {
  const item = write.item;

  await transaction.writeFact({
    fact: {
      type: 'item.ended',
      item: item.key,
      version: write.version,
      try: item.try !== null,
      reason: write.reason,
      value: write.value ?? null,
    },
    at: write.now,
  });

  await transaction.writeItemEnd({ key: item.key, reason: write.reason, value: write.value });

  await writeGoingCancels(transaction, {
    item,
    version: write.version,
    by: 'item-ended',
    now: write.now,
  });
}
