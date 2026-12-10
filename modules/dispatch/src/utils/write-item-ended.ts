import type { StoreTransaction, StoredItem } from '../types.ts';
import { writeCancelEntry } from './write-cancel-entry.ts';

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

  const open = await transaction.readOpenAttempts();

  const going = new Map(
    open
      .filter((attempt) => attempt.item === item.key && !attempt.cancelled)
      .map((attempt) => [attempt.key, attempt.step]),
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
      by: 'item-ended',
      now: write.now,
    });
  }
}
