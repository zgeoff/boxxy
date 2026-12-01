import type { AttemptNoteRow, StoreChange } from '@boxxy/model';

// Inserts the note, and writes no fact: the fact catalog has no type for a progress note.
export function buildAttemptNoteChange(note: AttemptNoteRow): StoreChange {
  return {
    at: note.at,
    writes: [{ op: 'insert', table: 'attempt_notes', row: note }],
    facts: [],
  };
}
