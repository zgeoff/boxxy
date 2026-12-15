import type { AwaitingItem } from '../types.ts';

export type AwaitingChange =
  | ({ readonly kind: 'waiting' } & AwaitingItem)

  // the item no longer awaits the message: it arrived, the flow moved on, or the item ended
  | { readonly kind: 'stopped'; readonly item: string; readonly message: string };

export interface AwaitingDiff {
  // what the next diff compares against
  readonly awaiting: readonly AwaitingItem[];

  // each pair that stopped, then each pair that started, in the order of the read
  readonly changes: readonly AwaitingChange[];
}

// Compares the awaiting set the last diff kept with the one the store holds now. A pair is one
// item and one message. A pair in both keeps the entry it had, so its report stays the one from
// when the wait began.
export function collectAwaitingChanges(
  before: readonly AwaitingItem[],
  read: readonly AwaitingItem[],
): AwaitingDiff {
  const kept = new Map(before.map((entry) => [toPairKey(entry), entry]));
  const readKeys = new Set(read.map((entry) => toPairKey(entry)));

  const stopped = before
    .filter((entry) => !readKeys.has(toPairKey(entry)))
    .map((entry): AwaitingChange => ({
      kind: 'stopped',
      item: entry.item,
      message: entry.message,
    }));

  const started = read
    .filter((entry) => !kept.has(toPairKey(entry)))
    .map((entry): AwaitingChange => ({
      kind: 'waiting',
      item: entry.item,
      message: entry.message,
      report: entry.report,
    }));

  return {
    awaiting: read.map((entry) => kept.get(toPairKey(entry)) ?? entry),
    changes: [...stopped, ...started],
  };
}

function toPairKey(entry: AwaitingItem): string {
  return JSON.stringify([entry.item, entry.message]);
}
