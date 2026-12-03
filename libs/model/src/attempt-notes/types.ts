import type { AttemptId, Instant } from '../types.ts';

// A session's own progress note on its attempt. Append-only, and a store row only: it writes no
// fact.
export interface AttemptNoteRow {
  readonly attempt: AttemptId;

  // 1, 2, 3… per attempt
  readonly seq: number;
  readonly at: Instant;
  readonly text: string;
}

export interface AttemptNoteStoreReader {
  // the attempt's notes, oldest first
  listAttemptNotes: (attempt: AttemptId) => Promise<AttemptNoteRow[]>;
}
