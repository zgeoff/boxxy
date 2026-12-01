import { expect, test } from 'bun:test';
import { sessionRecordSchema } from './session-record-schema.ts';

test('it keeps the scope of a record and drops the fields boxxy does not read', () => {
  const scope = {
    workspace: {
      path: '/tmp/boxxy-test/widget',
      branch: 'feat/widget',
      repoURL: 'https://git.example.test/example/widget.git',
      sha: null,
    },
    worktrees: [{ path: '/tmp/boxxy-test/widget-wt', branch: 'feat/widget-wt' }],
    branches: [{ name: 'feat/widget', repo: 'example/widget' }],
    pullRequests: [
      {
        repo: 'example/widget',
        number: 7,
        url: 'https://git.example.test/example/widget/pull/7',
        branch: 'feat/widget',
      },
    ],
  };

  const parsed: unknown = sessionRecordSchema.parse({
    format: 'atc.session-record',
    version: 1,
    session: 's1-fake',
    daemonID: 'daemon-1',
    target: 'box',
    revision: 2,
    updatedAt: '2026-11-01T09:00:00Z',
    scope,
  });

  expect(parsed).toStrictEqual({
    session: 's1-fake',
    target: 'box',
    revision: 2,
    updatedAt: '2026-11-01T09:00:00Z',
    scope,
  });
});

test('it refuses a record with more than 1000 pull requests', () => {
  const pullRequest = { repo: 'example/widget', number: 1, url: 'https://x.test/1', branch: 'b' };

  const record = {
    session: 's1-fake',
    target: 'box',
    revision: 1,
    updatedAt: '2026-11-01T09:00:00Z',
    scope: {
      workspace: { path: '/tmp/boxxy-test/widget', branch: null, repoURL: null, sha: null },
      worktrees: [],
      branches: [],
      pullRequests: Array.from({ length: 1001 }, () => pullRequest),
    },
  };

  expect(sessionRecordSchema.safeParse(record).success).toBe(false);
});
