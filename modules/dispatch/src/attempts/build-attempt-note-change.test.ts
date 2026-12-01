import { expect, test } from 'bun:test';
import { brandSchemas } from '@boxxy/model';
import { buildMockV1AttemptRow } from '@boxxy/model/test-utils/build-mock-v1-attempt-row';
import { buildAttemptNoteChange } from './build-attempt-note-change.ts';

test('it inserts the note at its time and writes no fact', () => {
  const note = {
    attempt: buildMockV1AttemptRow().id,
    seq: 3,
    at: brandSchemas.instant.parse(5000),
    text: 'Pushed the fix; next, the review answers.',
  };

  const change: unknown = buildAttemptNoteChange(note);

  expect(change).toStrictEqual({
    at: 5000,
    writes: [{ op: 'insert', table: 'attempt_notes', row: note }],
    facts: [],
  });
});
