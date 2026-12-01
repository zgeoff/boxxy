import type { AttemptTranscriptRow } from '@boxxy/model';

// What `attempt.get` and `item.get` show of an attempt's transcript row: no file name.
export function buildTranscriptSummary(row: AttemptTranscriptRow | null) {
  return row === null
    ? null
    : {
        state: row.state,
        bytes: row.bytes,
        rows: row.rows,
        savedAt: row.savedAt,
      };
}
