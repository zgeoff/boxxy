import { expect, test } from 'bun:test';
import { brandSchemas } from '@boxxy/model';
import { buildMockAttemptTranscriptRow } from '@boxxy/model/test-utils/build-mock-attempt-transcript-row';
import { buildTranscriptChange } from './build-transcript-change.ts';

test('it inserts each row and writes no fact', () => {
  const first = buildMockAttemptTranscriptRow();
  const second = buildMockAttemptTranscriptRow({ rows: 9 });
  const change: unknown = buildTranscriptChange([first, second], brandSchemas.instant.parse(5000));

  expect(change).toStrictEqual({
    at: 5000,
    writes: [
      { op: 'insert', table: 'attempt_transcripts', row: first },
      { op: 'insert', table: 'attempt_transcripts', row: second },
    ],
    facts: [],
  });
});
