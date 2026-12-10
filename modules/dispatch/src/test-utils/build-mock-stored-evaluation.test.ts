import { expect, test } from 'bun:test';
import { buildMockStoredEvaluation } from './build-mock-stored-evaluation.ts';

test('it builds a waiting evaluation with no faults', () => {
  expect(buildMockStoredEvaluation()).toStrictEqual({
    version: expect.any(String),
    flow: expect.any(String),
    trigger: expect.any(Number),
    verdict: { kind: 'waiting' },
    reads: expect.any(Array),
    awaits: [],
    filings: [],
    faults: [],
  });
});

test('it takes an override over a default', () => {
  expect(buildMockStoredEvaluation({ flow: 'triage' }).flow).toBe('triage');
});
