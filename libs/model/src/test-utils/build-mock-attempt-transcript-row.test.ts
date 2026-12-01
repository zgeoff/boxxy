import { expect, test } from 'bun:test';
import { rowSchemas } from '../rows/row-schemas.ts';
import { buildMockAttemptTranscriptRow } from './build-mock-attempt-transcript-row.ts';

test('it builds a saved row that the row schema parses', () => {
  const row = buildMockAttemptTranscriptRow();

  expect(rowSchemas.attempt_transcripts.parse(row)).toStrictEqual(row);
});

test('it applies overrides on top of the defaults', () => {
  const row = buildMockAttemptTranscriptRow({ state: 'missing' });

  expect(row).toStrictEqual(
    expect.objectContaining({ state: 'missing', path: 's1-fake.jsonl.gz' }),
  );
});
