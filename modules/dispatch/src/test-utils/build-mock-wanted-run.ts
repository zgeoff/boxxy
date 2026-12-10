import type { WantedRun } from '../types.ts';

export function buildMockWantedRun(overrides: Partial<WantedRun> = {}): WantedRun {
  return {
    item: 'bx-1',
    key: 'build/1',
    step: 'build',
    recipe: 'build-v1',
    input: { spec: 'Fix the parser' },
    continues: null,
    fields: { type: 'bug', step: 'build', recipe: 'build-v1', worker: 'agent', version: 'live' },
    wantedAt: 1000,
    pool: 'all',
    sortKey: [1000],
    ...overrides,
  };
}
