import type { StoredAttempt } from '../types.ts';

export function buildMockStoredAttempt(overrides: Partial<StoredAttempt> = {}): StoredAttempt {
  return {
    attemptId: 'at_1',
    item: 'bx-1',
    itemType: 'bug',
    flow: 'fix',
    key: 'build/1',
    step: 'build',
    recipe: 'build-v1',
    try: false,
    version: 'v-hash-1',
    worker: 'fn',
    function: 'build',
    attempt: 1,
    input: { spec: 'Fix the parser' },
    pool: 'all',
    state: 'running',
    session: 'ses_1',
    recorded: {},
    continues: null,
    resumable: null,
    usage: null,
    claimedAt: 1000,
    startedAt: 1000,
    cancelled: false,
    ...overrides,
  };
}
