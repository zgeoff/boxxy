import type { StoredEvaluation } from '../types.ts';

export function buildMockStoredEvaluation(
  overrides: Partial<StoredEvaluation> = {},
): StoredEvaluation {
  return {
    version: 'v-hash-1',
    flow: 'fix',
    trigger: 1,
    verdict: { kind: 'waiting' },
    reads: ['build/1'],
    awaits: [],
    filings: [],
    faults: [],
    ...overrides,
  };
}
