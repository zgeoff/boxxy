import type { DispatchStore } from '../types.ts';
import { getVersionHash } from '../utils/get-version-hash.ts';

export interface MessageInput {
  readonly store: DispatchStore;
  readonly item: string;

  // the message's name in the flow's `receives`
  readonly name: string;

  // parsed by the flow's schema for the message
  readonly value: unknown;

  // the caller who sent the message
  readonly by: string;

  // the hash of the live version
  readonly live: string;

  // ms since the epoch
  readonly now: number;
}

// `sequence`: the record sequence of the `message.received` fact
export type MessageWritten =
  | { readonly kind: 'received'; readonly sequence: number }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'ended' };

// One store transaction: the `message` entry, which adds 1 to the item's change count, and
// `message.received`.
export function writeMessage(input: MessageInput): Promise<MessageWritten> {
  return input.store.withTransaction(async (transaction) => {
    const item = await transaction.readItem(input.item);

    if (item === null) {
      return { kind: 'not-found' };
    }

    if (item.ended !== null) {
      return { kind: 'ended' };
    }

    const sequence = await transaction.writeFact({
      fact: {
        type: 'message.received',
        item: item.key,
        version: getVersionHash(item.version, input.live),
        try: item.try !== null,
        name: input.name,
        by: input.by,
        value: input.value ?? null,
      },
      at: input.now,
    });

    await transaction.writeHistoryEntry({
      kind: 'message',
      item: item.key,
      name: input.name,
      value: input.value,
      by: input.by,
    });

    return { kind: 'received', sequence };
  });
}
