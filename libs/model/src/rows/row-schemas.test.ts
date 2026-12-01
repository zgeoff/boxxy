import { expect, test } from 'bun:test';
import { buildMockLeaseRow } from '../test-utils/build-mock-lease-row.ts';
import { buildMockRelationRow } from '../test-utils/build-mock-relation-row.ts';
import { buildMockV1AttemptRow } from '../test-utils/build-mock-v1-attempt-row.ts';
import { buildMockV1ItemRow } from '../test-utils/build-mock-v1-item-row.ts';
import { buildMockV1LeverRow } from '../test-utils/build-mock-v1-lever-row.ts';
import { buildMockV1PullRequestRow } from '../test-utils/build-mock-v1-pull-request-row.ts';
import { rowSchemas } from './row-schemas.ts';

test.each([
  ['items', () => rowSchemas.items.parse(buildMockV1ItemRow())],
  ['relations', () => rowSchemas.relations.parse(buildMockRelationRow())],
  ['levers', () => rowSchemas.levers.parse(buildMockV1LeverRow())],
  ['attempts', () => rowSchemas.attempts.parse(buildMockV1AttemptRow())],
  ['leases', () => rowSchemas.leases.parse(buildMockLeaseRow())],
  ['pull_requests', () => rowSchemas.pull_requests.parse(buildMockV1PullRequestRow())],
])('it parses a %s row that its factory builds', (_table, parse) => {
  expect(parse).not.toThrow();
});

test('it parses a runner row', () => {
  const row = {
    id: 'runner-1',
    heartbeatAt: 1000,
    paused: true,
    pausedAt: null,
    pausedBy: null,
    pauseReason: null,
    pauseNoticedAt: null,
  };

  const parsed: unknown = rowSchemas.runners.parse(row);

  expect(parsed).toStrictEqual(row);
});

test('it parses an evidence row', () => {
  const row = {
    factId: '0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b77',
    attempt: '0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
    kind: 'pull_request',
    ref: 'https://github.com/acme/lamps/pull/7',
    observed: null,
    source: 'hook',
    at: 4000,
    head: null,
  };

  const parsed: unknown = rowSchemas.evidence.parse(row);

  expect(parsed).toStrictEqual(row);
});

test('it parses a saved attempt transcript row', () => {
  const row = {
    attempt: '0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
    state: 'saved',
    path: 's1-fake.jsonl.gz',
    bytes: 2048,
    rows: 12,
    savedAt: 5000,
    error: null,
  };

  const parsed: unknown = rowSchemas.attempt_transcripts.parse(row);

  expect(parsed).toStrictEqual(row);
});

test('it parses an attempt note row', () => {
  const row = {
    attempt: '0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
    seq: 1,
    at: 5000,
    text: 'Wrote the parser; next, the tests.',
  };

  const parsed: unknown = rowSchemas.attempt_notes.parse(row);

  expect(parsed).toStrictEqual(row);
});

test('it rejects an attempt note row with no text', () => {
  const row = { attempt: '0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70', seq: 1, at: 5000, text: '' };

  expect(rowSchemas.attempt_notes.safeParse(row).success).toBe(false);
});

test('it rejects an attempt transcript row in a state it does not know', () => {
  const row = {
    attempt: '0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
    state: 'lost',
    path: null,
    bytes: null,
    rows: null,
    savedAt: null,
    error: 'atc lists no such session',
  };

  expect(rowSchemas.attempt_transcripts.safeParse(row).success).toBe(false);
});

test('it rejects a lease row with a negative gen', () => {
  const row = { ...buildMockLeaseRow(), gen: -1 };

  expect(() => rowSchemas.leases.parse(row)).toThrow();
});
