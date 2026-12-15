import { expect, test } from 'bun:test';
import { pickMergeMove } from './pick-merge-move.ts';

test('it merges an open, clean pull request at every head with each required check green', () => {
  const move = pickMergeMove(
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab', '9f2c1ab'],
      checks: ['build'],
    },
    {
      kind: 'read',
      githubID: 7001,
      title: 'Add the widget polish',
      head: '9f2c1ab',
      state: 'open',
      mergeable: 'clean',
      checks: { build: 'success', lint: 'success', docs: 'failure' },
      baseRequired: ['lint'],
    },
  );

  expect(move).toStrictEqual({
    kind: 'merge',
    head: '9f2c1ab',
    title: 'Add the widget polish',
    touched: ['github:pull_request:7001'],
  });
});

test('it merges while GitHub has not worked out whether the head merges', () => {
  const move = pickMergeMove(
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: [] },
    {
      kind: 'read',
      githubID: 7001,
      title: 'Add the widget polish',
      head: '9f2c1ab',
      state: 'open',
      mergeable: 'unknown',
      checks: {},
      baseRequired: [],
    },
  );

  expect(move).toStrictEqual({
    kind: 'merge',
    head: '9f2c1ab',
    title: 'Add the widget polish',
    touched: ['github:pull_request:7001'],
  });
});

test('it answers stale with the current head when one head in heads differs from it', () => {
  const move = pickMergeMove(
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab', '1e0d3f4'],
      checks: [],
    },
    {
      kind: 'read',
      githubID: 7001,
      title: 'Add the widget polish',
      head: '9f2c1ab',
      state: 'open',
      mergeable: 'clean',
      checks: {},
      baseRequired: [],
    },
  );

  expect(move).toStrictEqual({
    kind: 'answer',
    result: {
      outcome: 'stale',
      value: { head: '9f2c1ab' },
      touched: ['github:pull_request:7001'],
    },
  });
});

test('it answers repair for a conflict', () => {
  const move = pickMergeMove(
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: [] },
    {
      kind: 'read',
      githubID: 7001,
      title: 'Add the widget polish',
      head: '9f2c1ab',
      state: 'open',
      mergeable: 'conflict',
      checks: {},
      baseRequired: [],
    },
  );

  expect(move).toStrictEqual({
    kind: 'answer',
    result: {
      outcome: 'repair',
      value: { cause: 'conflict', failed: [] },
      touched: ['github:pull_request:7001'],
    },
  });
});

test('it answers repair with each red required check, from the input and the base branch', () => {
  const move = pickMergeMove(
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: ['build'] },
    {
      kind: 'read',
      githubID: 7001,
      title: 'Add the widget polish',
      head: '9f2c1ab',
      state: 'open',
      mergeable: 'clean',
      checks: { build: 'failure', lint: 'failure', docs: 'pending' },
      baseRequired: ['lint', 'docs'],
    },
  );

  expect(move).toStrictEqual({
    kind: 'answer',
    result: {
      outcome: 'repair',
      value: { cause: 'checks-red', failed: ['build', 'lint'] },
      touched: ['github:pull_request:7001'],
    },
  });
});

test('it waits with each required check that is pending, has no run or ended otherwise', () => {
  const move = pickMergeMove(
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: ['build'] },
    {
      kind: 'read',
      githubID: 7001,
      title: 'Add the widget polish',
      head: '9f2c1ab',
      state: 'open',
      mergeable: 'clean',
      checks: { build: 'pending', lint: 'other', docs: 'success' },
      baseRequired: ['lint', 'preview', 'docs'],
    },
  );

  expect(move).toStrictEqual({
    kind: 'wait',
    result: {
      outcome: 'stalled',
      value: { pending: ['build', 'lint', 'preview'] },
      touched: ['github:pull_request:7001'],
    },
  });
});

test('it waits when a required check has no run at the head', () => {
  const move = pickMergeMove(
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: ['build'] },
    {
      kind: 'read',
      githubID: 7001,
      title: 'Add the widget polish',
      head: '9f2c1ab',
      state: 'open',
      mergeable: 'clean',
      checks: {},
      baseRequired: [],
    },
  );

  expect(move).toStrictEqual({
    kind: 'wait',
    result: {
      outcome: 'stalled',
      value: { pending: ['build'] },
      touched: ['github:pull_request:7001'],
    },
  });
});

test('it waits for a required check named like an object property when it has no run', () => {
  const move = pickMergeMove(
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: ['constructor'],
    },
    {
      kind: 'read',
      githubID: 7001,
      title: 'Add the widget polish',
      head: '9f2c1ab',
      state: 'open',
      mergeable: 'clean',
      checks: { build: 'success' },
      baseRequired: [],
    },
  );

  expect(move).toStrictEqual({
    kind: 'wait',
    result: {
      outcome: 'stalled',
      value: { pending: ['constructor'] },
      touched: ['github:pull_request:7001'],
    },
  });
});

test('it answers stalled at once when no required check is pending and one ended neither green nor red', () => {
  const move = pickMergeMove(
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: ['build'] },
    {
      kind: 'read',
      githubID: 7001,
      title: 'Add the widget polish',
      head: '9f2c1ab',
      state: 'open',
      mergeable: 'clean',
      checks: { build: 'other', lint: 'success' },
      baseRequired: ['lint'],
    },
  );

  expect(move).toStrictEqual({
    kind: 'answer',
    result: {
      outcome: 'stalled',
      value: { pending: ['build'] },
      touched: ['github:pull_request:7001'],
    },
  });
});

test('it answers merged for a pull request already merged at every head', () => {
  const move = pickMergeMove(
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: [] },
    {
      kind: 'read',
      githubID: 7001,
      title: 'Add the widget polish',
      head: '9f2c1ab',
      state: 'merged',
      mergeCommit: 'c0ffee1',
    },
  );

  expect(move).toStrictEqual({
    kind: 'answer',
    result: {
      outcome: 'merged',
      value: { commit: 'c0ffee1' },
      touched: ['github:pull_request:7001'],
    },
  });
});

test('it answers stale for a pull request merged at another head', () => {
  const move = pickMergeMove(
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['1e0d3f4'], checks: [] },
    {
      kind: 'read',
      githubID: 7001,
      title: 'Add the widget polish',
      head: '9f2c1ab',
      state: 'merged',
      mergeCommit: 'c0ffee1',
    },
  );

  expect(move).toStrictEqual({
    kind: 'answer',
    result: {
      outcome: 'stale',
      value: { head: '9f2c1ab' },
      touched: ['github:pull_request:7001'],
    },
  });
});

test('it answers closed for a pull request closed unmerged', () => {
  const move = pickMergeMove(
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: [] },
    {
      kind: 'read',
      githubID: 7001,
      title: 'Add the widget polish',
      head: '9f2c1ab',
      state: 'closed',
    },
  );

  expect(move).toStrictEqual({
    kind: 'answer',
    result: { outcome: 'closed', value: {}, touched: ['github:pull_request:7001'] },
  });
});

test('it answers blocked with the reason for a pull request GitHub can not read', () => {
  const move = pickMergeMove(
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: [] },
    { kind: 'unreadable', reason: 'GitHub holds no pull request acme/widgets#412' },
  );

  expect(move).toStrictEqual({
    kind: 'answer',
    result: {
      outcome: 'blocked',
      value: { reason: 'GitHub holds no pull request acme/widgets#412' },
    },
  });
});

test('it answers stale with the current head for a pull request read at a moved head', () => {
  const move = pickMergeMove(
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: [] },
    {
      kind: 'read',
      githubID: 7001,
      title: 'Add the widget polish',
      head: '1e0d3f4',
      state: 'moved',
    },
  );

  expect(move).toStrictEqual({
    kind: 'answer',
    result: {
      outcome: 'stale',
      value: { head: '1e0d3f4' },
      touched: ['github:pull_request:7001'],
    },
  });
});
