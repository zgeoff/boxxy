import type { StoredWantedRun } from '../types.ts';
import { buildMockWantedRun } from './build-mock-wanted-run.ts';

export function buildMockStoredWantedRun(
  overrides: Partial<StoredWantedRun> = {},
): StoredWantedRun {
  return {
    ...buildMockWantedRun(),
    attempt: 1,
    version: 'v-hash-1',
    stale: false,
    ...overrides,
  };
}
