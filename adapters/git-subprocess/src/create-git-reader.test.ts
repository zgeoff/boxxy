import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createGitReader } from './create-git-reader.ts';

async function setupTest() {
  const folder = await mkdtemp(path.join(tmpdir(), 'boxxy-test-git-'));

  onTestFinished(() => rm(folder, { recursive: true, force: true }));

  return { folder, readGit: createGitReader() };
}

test('it gives the bytes git printed to stdout', async () => {
  const ctx = await setupTest();

  await ctx.readGit(['init', '--quiet', ctx.folder]);

  const result = await ctx.readGit(['-C', ctx.folder, 'symbolic-ref', '--short', 'HEAD']);

  expect(result.exitCode).toBe(0);
  expect(result.stdout).toBeInstanceOf(Uint8Array);
});

test('it gives a non-zero exit code when git fails', async () => {
  const ctx = await setupTest();
  const result = await ctx.readGit(['-C', ctx.folder, 'rev-parse', '--verify', '--quiet', 'HEAD']);

  expect(result.exitCode).not.toBe(0);
});

test('it answers with exit code 127 and the reason when there is no git to run', async () => {
  const readGit = createGitReader('boxxy-test-no-such-git');

  const result = await readGit(['status']);

  expect(result.exitCode).toBe(127);
  expect(result.stderr).not.toBe('');
});

test('it gives the text git printed to stderr', async () => {
  const ctx = await setupTest();
  const result = await ctx.readGit(['-C', path.join(ctx.folder, 'missing'), 'status']);

  expect(result.stderr).toContain('missing');
});
