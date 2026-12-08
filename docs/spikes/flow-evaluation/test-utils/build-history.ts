import type { HistoryEntry } from '../engine/types.ts';

type Unsequenced = HistoryEntry extends infer Entry
  ? Entry extends HistoryEntry
    ? Omit<Entry, 'sequence'>
    : never
  : never;

// Numbers the entries from 1, in the order given.
export function buildHistory(entries: readonly Unsequenced[]): HistoryEntry[] {
  return entries.map((entry, position) => ({ ...entry, sequence: position + 1 }) as HistoryEntry);
}

export function buildDone(
  key: string,
  step: string,
  outcome: string,
  value: unknown,
  input: unknown = {},
): Unsequenced {
  return { kind: 'attempt', key, step, input, settled: 'done', outcome, value };
}

export function buildFailed(key: string, step: string, input: unknown = {}): Unsequenced {
  return { kind: 'attempt', key, step, input, settled: 'failed', outcome: null, value: null };
}
