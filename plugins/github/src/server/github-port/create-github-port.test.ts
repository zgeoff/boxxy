import { expect, test } from 'bun:test';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createFakeGitHub } from '@zgeoff/testing/github';
import { mockNetwork } from '../../test-utils/mock-network.ts';
import { createGithubPort } from './create-github-port.ts';

function setupTest() {
  const clock = createFakeClock({ startMs: Date.parse('2026-12-10T09:00:00Z') });
  const github = createFakeGitHub({ clock });
  const app = github.apps.seed({ id: 1234 });

  mockNetwork.use(...github.handlers);

  const port = createGithubPort({
    app: { id: app.id, privateKey: app.privateKey },
    repos: ['acme/widgets', 'acme/gadgets'],
    fetch: globalThis.fetch,
    nowMs: () => clock.now(),
  });

  return {
    github,
    port,
    installApp: (repos: readonly string[]) =>
      github.installations.seed({
        appID: app.id,
        repos,
        permissions: { contents: 'write', pull_requests: 'write' },
      }),
    listBranchNames: (repo: string) => github.branches.list({ repo }).map((branch) => branch.name),
    failBranchDeletes: (status: number, message: string) => {
      github.intercept((request, answer) =>
        request.method === 'DELETE' && request.url.includes('/git/refs/heads/')
          ? Response.json({ message }, { status })
          : answer(),
      );
    },
  };
}

test('it lists the open pull requests labelled try from the branches of the try, in each installed repo', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/widgets', private: true, files: { 'a.txt': 'plain' } });
  ctx.github.repos.seed({ fullName: 'acme/gadgets', private: true, files: { 'a.txt': 'plain' } });
  ctx.installApp(['acme/widgets']);

  ctx.github.pulls.seed({
    repo: 'acme/widgets',
    number: 413,
    head: 'try/try_3/polish',
    files: { 'a.txt': 'polished' },
    labels: ['try'],
  });

  ctx.github.pulls.seed({
    repo: 'acme/widgets',
    number: 414,
    head: 'try/try_3/by-hand',
    files: { 'a.txt': 'polished by hand' },
    labels: [],
  });

  ctx.github.pulls.seed({
    repo: 'acme/widgets',
    number: 415,
    head: 'try/try_30/polish',
    files: { 'a.txt': 'polished again' },
    labels: ['try'],
  });

  await expect(ctx.port.listTryWork('try_3')).resolves.toStrictEqual([
    { ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/try_3/polish' },
  ]);
});

test('it closes the pull request and deletes its branch, and a second close changes nothing', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/widgets', private: true, files: { 'a.txt': 'plain' } });
  ctx.installApp(['acme/widgets']);

  ctx.github.pulls.seed({
    repo: 'acme/widgets',
    number: 413,
    head: 'try/try_3/polish',
    files: { 'a.txt': 'polished' },
    labels: ['try'],
  });

  const work = { ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/try_3/polish' };

  await ctx.port.closeTryWork(work);
  await ctx.port.closeTryWork(work);

  expect({
    state: ctx.github.pulls.read(work.ref)?.state,
    branches: ctx.listBranchNames('acme/widgets'),
  }).toStrictEqual({ state: 'closed', branches: ['main'] });
});

test('it lists each branch of the try, with or without a pull request, in each installed repo', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/widgets', private: true, files: { 'a.txt': 'plain' } });
  ctx.github.repos.seed({ fullName: 'acme/gadgets', private: true, files: { 'a.txt': 'plain' } });
  ctx.installApp(['acme/widgets']);

  ctx.github.pulls.seed({
    repo: 'acme/widgets',
    number: 413,
    head: 'try/try_3/polish',
    files: { 'a.txt': 'polished' },
    labels: ['try'],
  });

  ctx.github.branches.seed({ repo: 'acme/widgets', name: 'try/try_3/upload' });
  ctx.github.branches.seed({ repo: 'acme/widgets', name: 'try/try_30/upload' });

  await expect(ctx.port.listTryBranches('try_3')).resolves.toStrictEqual([
    { repo: 'acme/widgets', branch: 'try/try_3/polish' },
    { repo: 'acme/widgets', branch: 'try/try_3/upload' },
  ]);
});

test('it lists the branches of the try in each repo when another installed repo has no commits', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/widgets', private: true, files: { 'a.txt': 'plain' } });
  ctx.github.repos.seed({ fullName: 'acme/gadgets', private: true });
  ctx.installApp(['acme/widgets', 'acme/gadgets']);
  ctx.github.branches.seed({ repo: 'acme/widgets', name: 'try/try_3/upload' });

  await expect(ctx.port.listTryBranches('try_3')).resolves.toStrictEqual([
    { repo: 'acme/widgets', branch: 'try/try_3/upload' },
  ]);
});

test('it deletes a branch of the try, and a second delete of it changes nothing', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/widgets', private: true, files: { 'a.txt': 'plain' } });
  ctx.installApp(['acme/widgets']);
  ctx.github.branches.seed({ repo: 'acme/widgets', name: 'try/try_3/upload' });

  const branch = { repo: 'acme/widgets', branch: 'try/try_3/upload' };

  await ctx.port.removeTryBranch(branch);
  await ctx.port.removeTryBranch(branch);

  expect(ctx.listBranchNames('acme/widgets')).toStrictEqual(['main']);
});

test('it lists no pull request whose head branch lives in a fork', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/widgets', private: true, files: { 'a.txt': 'plain' } });
  ctx.installApp(['acme/widgets']);

  ctx.github.pulls.seed({
    repo: 'acme/widgets',
    number: 413,
    headRepo: 'stranger/widgets',
    head: 'try/try_3/polish',
    files: { 'a.txt': 'polished' },
    labels: ['try'],
  });

  await expect(ctx.port.listTryWork('try_3')).resolves.toStrictEqual([]);
});

test('it deletes a branch whose name holds a character a URL reserves', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/widgets', private: true, files: { 'a.txt': 'plain' } });
  ctx.installApp(['acme/widgets']);

  ctx.github.pulls.seed({
    repo: 'acme/widgets',
    number: 413,
    head: 'try/try_3/part#two',
    files: { 'a.txt': 'polished' },
    labels: ['try'],
  });

  await ctx.port.closeTryWork({
    ref: { repo: 'acme/widgets', number: 413 },
    branch: 'try/try_3/part#two',
  });

  expect(ctx.listBranchNames('acme/widgets')).toStrictEqual(['main']);
});

test('it throws when GitHub refuses the delete of a branch that still exists', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/widgets', private: true, files: { 'a.txt': 'plain' } });
  ctx.installApp(['acme/widgets']);

  ctx.github.pulls.seed({
    repo: 'acme/widgets',
    number: 413,
    head: 'try/try_3/polish',
    files: { 'a.txt': 'polished' },
    labels: ['try'],
  });

  ctx.failBranchDeletes(422, 'Cannot delete this protected branch');

  const work = { ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/try_3/polish' };

  await expect(ctx.port.closeTryWork(work)).rejects.toThrow(
    'GitHub answered 422 to DELETE /repos/acme/widgets/git/refs/heads/try/try_3/polish',
  );
});

test('it still lists the work after its branch delete fails, so a second close can finish it', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/widgets', private: true, files: { 'a.txt': 'plain' } });
  ctx.github.repos.seed({ fullName: 'acme/gadgets', private: true, files: { 'a.txt': 'plain' } });
  ctx.installApp(['acme/widgets']);

  ctx.github.pulls.seed({
    repo: 'acme/widgets',
    number: 413,
    head: 'try/try_3/polish',
    files: { 'a.txt': 'polished' },
    labels: ['try'],
  });

  ctx.failBranchDeletes(500, 'Server Error');

  const work = { ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/try_3/polish' };

  const settled = await Promise.allSettled([ctx.port.closeTryWork(work)]);

  expect({
    close: settled[0]?.status,
    listed: await ctx.port.listTryWork('try_3'),
  }).toStrictEqual({ close: 'rejected', listed: [work] });
});
