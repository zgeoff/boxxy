import { expect, test } from 'bun:test';
import { runGit } from './run-git.ts';
import type { Spawn, SpawnOptions } from './types.ts';

interface Reply {
  readonly stdout: string;
  readonly stderr: string;
  readonly code: number;
}

function setupTest(reply: Reply) {
  const calls: { argv: readonly string[]; options: SpawnOptions }[] = [];

  const spawn: Spawn = (argv, options) => {
    calls.push({ argv, options });

    return {
      pid: 1,
      stdout: { text: () => Promise.resolve(reply.stdout) },
      stderr: { text: () => Promise.resolve(reply.stderr) },
      exited: Promise.resolve(reply.code),
      exitCode: reply.code,
      signalCode: null,
    };
  };

  return { calls, git: { env: { GIT_TERMINAL_PROMPT: '0' }, spawn } };
}

test('it starts git in the folder with the env it is given and returns its trimmed stdout', async () => {
  const ctx = setupTest({ stdout: 'a1b2c3\n', stderr: '', code: 0 });

  const head = await runGit(ctx.git, '/mirrors/widgets', ['rev-parse', 'HEAD']);

  expect({ head, calls: ctx.calls }).toStrictEqual({
    head: 'a1b2c3',
    calls: [
      {
        argv: ['git', 'rev-parse', 'HEAD'],
        options: { cwd: '/mirrors/widgets', env: { GIT_TERMINAL_PROMPT: '0' } },
      },
    ],
  });
});

test('it throws with the stderr of a git that exits with a code', async () => {
  const ctx = setupTest({ stdout: '', stderr: 'fatal: not a repository\n', code: 128 });
  const result = runGit(ctx.git, '/mirrors/widgets', ['status']);

  await expect(result).rejects.toMatchObject({
    message: 'git status failed: fatal: not a repository',
  });
});
