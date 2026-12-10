import type { WantedRun } from '../types.ts';

export function buildMockWantedRun(overrides: Partial<WantedRun> = {}): WantedRun {
  return {
    key: 'build/1',
    step: 'build',
    recipe: 'build-v1',
    input: { spec: 'Fix the parser' },
    continues: null,
    fields: { type: 'bug', step: 'build', recipe: 'build-v1', worker: 'agent', version: 'live' },
    itemType: 'bug',
    try: false,
    ranWith: { recipeHash: 'rh-build-1', worker: 'agent', function: null, inputs: {} },
    wantedAt: 1000,
    pool: 'all',
    sortKey: [1000],
    ...overrides,
  };
}
