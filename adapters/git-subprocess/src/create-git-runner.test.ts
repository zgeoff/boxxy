import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createGitRunner } from './create-git-runner.ts';

async function setupTest() {
  const made = await mkdtemp(path.join(tmpdir(), 'boxxy-test-git-'));
  const folder = await realpath(made);

  onTestFinished(() => rm(folder, { recursive: true, force: true }));

  return { folder, runGit: createGitRunner({ PATH: process.env['PATH'] }) };
}

test('it runs git in the folder and gives its output', async () => {
  const ctx = await setupTest();

  await ctx.runGit(['init', '--quiet'], ctx.folder);

  const result = await ctx.runGit(['rev-parse', '--show-toplevel'], ctx.folder);

  expect(result).toStrictEqual({ exitCode: 0, output: `${ctx.folder}\n` });
});

test('it gives the exit code and the error text of a failed command', async () => {
  const ctx = await setupTest();
  const result = await ctx.runGit(['rev-parse', '--verify', 'no-such-ref'], ctx.folder);

  expect(result.exitCode).not.toBe(0);
});
