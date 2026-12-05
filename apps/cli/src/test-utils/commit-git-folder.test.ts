import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commitGitFolder } from './commit-git-folder.ts';
import { runRealGit } from './run-real-git.ts';

async function setupTest() {
  const folder = await mkdtemp(join(tmpdir(), 'boxxy-test-git-repo-'));

  onTestFinished(() => rm(folder, { recursive: true, force: true }));

  return { repo: join(folder, 'repo') };
}

test('it commits each file and returns the commit', async () => {
  const ctx = await setupTest();

  const commit = await commitGitFolder({
    folder: ctx.repo,
    files: { 'README.md': 'readme\n', 'docs/a.md': 'a\n' },
  });

  const tracked = await runRealGit(['ls-tree', '-r', '--name-only', commit], ctx.repo);
  const status = await runRealGit(['status', '--porcelain'], ctx.repo);

  expect(tracked.output).toBe('README.md\ndocs/a.md\n');
  expect(status.output).toBe('');
});

test('it commits each link as a symbolic link', async () => {
  const ctx = await setupTest();

  const commit = await commitGitFolder({
    folder: ctx.repo,
    files: { 'b/README.md': 'readme\n' },
    links: { 'a/b': '../b' },
  });

  const tree = await runRealGit(['ls-tree', commit, 'a/b'], ctx.repo);

  expect(tree.output).toStartWith('120000 blob ');
});
