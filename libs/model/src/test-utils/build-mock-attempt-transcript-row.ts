import { faker } from '@faker-js/faker';
import { brandSchemas } from '../rows/brand-schemas.ts';
import type { AttemptTranscriptRow } from '../transcripts/types.ts';

// A saved row by default, of a file with 10 transcript rows.
export function buildMockAttemptTranscriptRow(
  overrides: Partial<AttemptTranscriptRow> = {},
): AttemptTranscriptRow {
  return {
    attempt: brandSchemas.attemptId.parse(faker.string.uuid({ version: 7 })),
    state: 'saved',
    path: 's1-fake.jsonl.gz',
    bytes: 2048,
    rows: 10,
    savedAt: brandSchemas.instant.parse(faker.number.int({ max: 1_800_000_000_000 })),
    error: null,
    ...overrides,
  };
}
