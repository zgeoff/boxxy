import type { StoredWantedRun } from '../types.ts';
import { buildMockWantedRun } from './build-mock-wanted-run.ts';

export function buildMockStoredWantedRun(
  overrides: Partial<StoredWantedRun> = {},
): StoredWantedRun {
  return {
    ...buildMockWantedRun(),
    item: 'bx-1',
    attempt: 1,
    version: 'v-hash-1',
    flow: 'fix',
    stale: false,
    ...overrides,
  };
}
