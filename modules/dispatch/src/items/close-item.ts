import type { DispatchStore } from '../types.ts';
import { getVersionHash } from '../utils/get-version-hash.ts';
import { writeItemEnded } from '../utils/write-item-ended.ts';

export interface CloseItemInput {
  readonly store: DispatchStore;
  readonly key: string;

  // why the item closes
  readonly reason: string;

  // the hash of the live version
  readonly live: string;

  // ms since the epoch
  readonly now: number;
}

export type Closed =
  | { readonly kind: 'closed' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'ended' };

// A person's close, in one store transaction: the `close` entry, and the item's end with the close's
// reason, which writes `item.ended` and cancels each of its keys with an attempt going. Every later
// evaluation of the item ends it with the same reason.
export function closeItem(input: CloseItemInput): Promise<Closed> {
  return input.store.withTransaction(async (transaction) => {
    const item = await transaction.readItem(input.key);

    if (item === null) {
      return { kind: 'not-found' };
    }

    if (item.ended !== null) {
      return { kind: 'ended' };
    }

    await transaction.writeHistoryEntry({ kind: 'close', item: item.key, reason: input.reason });

    await writeItemEnded(transaction, {
      item,
      reason: input.reason,
      value: null,
      version: getVersionHash(item.version, input.live),
      now: input.now,
    });

    return { kind: 'closed' };
  });
}
