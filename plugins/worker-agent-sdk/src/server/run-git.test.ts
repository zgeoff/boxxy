import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createTempDir } from '@zgeoff/testing/fs';
import { startSpawn } from '../test-utils/start-spawn.ts';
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

  const clock = createFakeClock();
  let connections = 0;

  // a remote that takes the connection and sends nothing
  const remote = Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      open: () => {
        connections += 1;
      },
      data: () => {},
    },
  });

  onTestFinished(() => {
    remote.stop(true);
  });

  return {
    calls,
    clock,
    git: { env: { GIT_TERMINAL_PROMPT: '0' }, spawn, clock },

    // git itself, in place of the reply
    realGit: {
      env: { PATH: process.env['PATH'], GIT_TERMINAL_PROMPT: '0' },
      spawn: startSpawn,
      clock,
    },
    folder: createTempDir('run-git').path,
    silentURL: `http://127.0.0.1:${remote.port}/acme/widgets.git`,
    waitForConnection: () =>
      waitFor(() => {
        expect(connections).toBe(1);
      }),
  };
}

test('it starts git in the folder with the env it is given and returns its trimmed stdout', async () => {
  const ctx = setupTest({ stdout: 'a1b2c3\n', stderr: '', code: 0 });

  const head = await runGit(ctx.git, '/mirrors/widgets', ['rev-parse', 'HEAD']);

  expect({ head, calls: ctx.calls }).toStrictEqual({
    head: 'a1b2c3',
    calls: [
      {
        argv: ['git', 'rev-parse', 'HEAD'],
        options: {
          cwd: '/mirrors/widgets',
          env: { GIT_TERMINAL_PROMPT: '0' },
          detached: true,
        },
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

test('it kills a git whose remote never answers once the time limit passes', async () => {
  const ctx = setupTest({ stdout: '', stderr: '', code: 0 });
  const listed = runGit(ctx.realGit, ctx.folder, ['ls-remote', ctx.silentURL]);

  await ctx.waitForConnection();

  ctx.clock.advance(600_000);

  await expect(listed).rejects.toMatchObject({
    message: `git ls-remote ${ctx.silentURL} took more than 10 minutes`,
  });
});
