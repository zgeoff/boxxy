import type { AttemptTranscriptRow, Instant, StoreChange } from '@boxxy/model';

// Inserts one transcript row per attempt, and writes no fact: the fact catalog has no type for
// cleanup.
export function buildTranscriptChange(
  rows: readonly AttemptTranscriptRow[],
  at: Instant,
): StoreChange {
  return {
    at,
    writes: rows.map((row) => ({ op: 'insert', table: 'attempt_transcripts', row })),
    facts: [],
  };
}
