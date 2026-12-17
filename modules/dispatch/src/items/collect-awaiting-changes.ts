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

// Compares the awaiting set the last diff kept with the one the store holds now. A wait is one item,
// one message and the report the store keeps for it, which stays the same for as long as the wait
// lasts. So a new report for the same item and message is a new wait: `stopped`, then `waiting`.
export function collectAwaitingChanges(
  before: readonly AwaitingItem[],
  read: readonly AwaitingItem[],
): AwaitingDiff {
  const beforeKeys = new Set(before.map((entry) => toWaitKey(entry)));
  const readKeys = new Set(read.map((entry) => toWaitKey(entry)));

  const stopped = before
    .filter((entry) => !readKeys.has(toWaitKey(entry)))
    .map((entry): AwaitingChange => ({
      kind: 'stopped',
      item: entry.item,
      message: entry.message,
    }));

  const started = read
    .filter((entry) => !beforeKeys.has(toWaitKey(entry)))
    .map((entry): AwaitingChange => ({
      kind: 'waiting',
      item: entry.item,
      message: entry.message,
      report: entry.report,
    }));

  return { awaiting: read, changes: [...stopped, ...started] };
}

function toWaitKey(entry: AwaitingItem): string {
  return JSON.stringify([
    entry.item,
    entry.message,
    entry.report?.name ?? null,
    entry.report?.key ?? null,
  ]);
}
