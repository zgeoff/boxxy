import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { defineProcess, defineStep } from '@boxxy/kit';
import type { ProcessBody } from '@boxxy/kit/server';
import type { HostedAttempt, Reading, WorkerPort } from '@boxxy/model';
import { getWorktreePath } from '@boxxy/worker-agent-sdk/server';
import type { SpawnOptions } from '@boxxy/worker-agent-sdk/server';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createTempDir } from '@zgeoff/testing/fs';
import { createGitRepo, readGitEnv, readGitHead } from '@zgeoff/testing/git';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { buildMockStartRequest } from '../test-utils/build-mock-start-request.ts';
import { startSpawn } from '../test-utils/start-spawn.ts';
import { hostProcess } from './host-process.ts';
import { workerProcess } from './worker-process.ts';

function setupTest() {
  const work = createTempDir('worker-process');
  const root = path.join(work.path, 'root');
  const gitEnv = readGitEnv(work.path);

  const remotes = new Map<string, string>();

  // each subprocess the plug-in started through the fake `fake-lint` command, which the fake
  // spawn answers itself; every other command starts for real
  const faked: { argv: readonly string[]; options: SpawnOptions }[] = [];

  const check = defineStep({
    name: 'check',
    input: z.object({ path: z.string() }),
    outcomes: { read: z.object({ code: z.number(), stdout: z.string() }) },
  });

  const lint = defineProcess({
    name: 'lint',
    step: check,
    settings: z.object({}),
    effects: 'read',
  });

  const dependencies = {
    clock: createFakeClock({ startMs: 1000 }),
    gitEnv,
    spawn: (argv: readonly string[], options: SpawnOptions) => {
      if (argv[0] !== 'fake-lint') {
        return startSpawn(argv, options);
      }

      faked.push({ argv, options });

      return {
        pid: 4321,
        stdout: { text: () => Promise.resolve('3 problems\n') },
        stderr: { text: () => Promise.resolve('') },
        exited: Promise.resolve(2),
        exitCode: 2,
        signalCode: null,
      };
    },
    toRemoteURL: (repo: string) => remotes.get(repo) ?? path.join(work.path, 'missing', repo),
  };

  return {
    root,
    gitEnv,
    remotes,
    faked,
    lint,
    dependencies,
    buildPort: (processes: readonly ProcessBody[]): WorkerPort => {
      const plugin = workerProcess({ root, processes }, dependencies);
      const port = plugin.hosts['proc'];

      invariant(port, 'the plug-in hosts proc');

      return port;
    },
    readEnd: (port: WorkerPort, attempt: HostedAttempt): Promise<Reading> =>
      waitFor(async () => {
        const reading = await port.read(attempt);

        invariant(reading.kind !== 'going', 'the command is still going');

        return reading;
      }),
  };
}

test("it passes the command's exit code and stdout to outcome, and reads its result as the step's outcome", async () => {
  const ctx = setupTest();

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: (input) => [
        process.execPath,
        '-e',
        `console.log("lint ${input.path}"); process.exit(3)`,
      ],
      env: () => ({}),
      outcome: (_folder, exit) =>
        Promise.resolve({
          result: { outcome: 'read', value: { code: exit.code, stdout: exit.stdout } },
        }),
    }),
  ]);

  const started = await port.start(buildMockStartRequest());
  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  expect(started).toStrictEqual({ kind: 'started', session: 'at_1', recorded: {} });

  expect(reading).toStrictEqual({
    kind: 'done',
    outcome: 'read',
    value: { code: 3, stdout: 'lint src\n' },
    usage: { kind: 'unavailable' },
  });
});

test('it passes command the input as the step parsed it, without parsing it again', async () => {
  const ctx = setupTest();

  const count = defineStep({
    name: 'count',
    input: z.object({ limit: z.string().transform(Number) }),
    outcomes: { read: z.object({ code: z.number(), stdout: z.string() }) },
  });

  const counter = defineProcess({
    name: 'counter',
    step: count,
    settings: z.object({}),
    effects: 'read',
  });

  const port = ctx.buildPort([
    hostProcess(counter, {
      command: (input) => [process.execPath, '-e', `console.log(${String(input.limit + 1)})`],
      env: () => ({}),
      outcome: (_folder, exit) =>
        Promise.resolve({
          result: { outcome: 'read', value: { code: exit.code, stdout: exit.stdout } },
        }),
    }),
  ]);

  await port.start(buildMockStartRequest({ function: 'counter', input: { limit: 42 } }));

  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  expect(reading).toStrictEqual({
    kind: 'done',
    outcome: 'read',
    value: { code: 0, stdout: '43\n' },
    usage: { kind: 'unavailable' },
  });
});

test('it reads the usage that outcome returns as the attempt usage', async () => {
  const ctx = setupTest();

  const usage = {
    kind: 'reported',
    models: [
      {
        provider: 'anthropic',
        model: 'claude-haiku-4-5',
        inputTokens: 900,
        outputTokens: 120,
        cacheReadInputTokens: 0,
        cacheWriteInputTokens: 0,
      },
    ],
    cost: { usd: 0.01, basis: 'list-price' },
  } as const;

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [process.execPath, '-e', 'console.log("reviewed")'],
      env: () => ({}),
      outcome: (_folder, exit) =>
        Promise.resolve({
          result: { outcome: 'read', value: { code: exit.code, stdout: exit.stdout } },
          usage,
        }),
    }),
  ]);

  await port.start(buildMockStartRequest());

  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  expect(reading).toStrictEqual({
    kind: 'done',
    outcome: 'read',
    value: { code: 0, stdout: 'reviewed\n' },
    usage,
  });
});

test('it reads the usage as unavailable when outcome returns none', async () => {
  const ctx = setupTest();

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [process.execPath, '-e', 'console.log("clean")'],
      env: () => ({}),
      outcome: () =>
        Promise.resolve({ result: { outcome: 'read', value: { code: 0, stdout: '' } } }),
    }),
  ]);

  await port.start(buildMockStartRequest());

  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  expect(reading).toStrictEqual({
    kind: 'done',
    outcome: 'read',
    value: { code: 0, stdout: '' },
    usage: { kind: 'unavailable' },
  });
});

test('it runs the command with only the environment that env returns for the try', async () => {
  const ctx = setupTest();

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [process.execPath, '-e', 'console.log(JSON.stringify(process.env))'],
      env: (attemptTry) => ({ LINT_TRY: attemptTry?.id ?? 'none' }),
      outcome: (_folder, exit) =>
        Promise.resolve({
          result: { outcome: 'read', value: { code: exit.code, stdout: exit.stdout } },
        }),
    }),
  ]);

  await port.start(buildMockStartRequest({ try: { id: 'try_7' } }));

  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  expect(reading).toStrictEqual({
    kind: 'done',
    outcome: 'read',
    value: { code: 0, stdout: '{"LINT_TRY":"try_7"}\n' },
    usage: { kind: 'unavailable' },
  });
});

test('it passes outcome the folder the command ran in', async () => {
  const ctx = setupTest();

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [
        process.execPath,
        '-e',
        'require("fs").writeFileSync("report.txt", "4 warnings")',
      ],
      env: () => ({}),
      outcome: (folder, exit) =>
        Promise.resolve({
          result: {
            outcome: 'read',
            value: {
              code: exit.code,
              stdout: readFileSync(path.join(folder, 'report.txt'), 'utf8'),
            },
          },
        }),
    }),
  ]);

  await port.start(buildMockStartRequest());

  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  expect(reading).toStrictEqual({
    kind: 'done',
    outcome: 'read',
    value: { code: 0, stdout: '4 warnings' },
    usage: { kind: 'unavailable' },
  });
});

test("it runs the command in a worktree of the run's repo at the default branch's head, and records the repo and the commit", async () => {
  const ctx = setupTest();

  const widgets = await createGitRepo(ctx.gitEnv, [
    { message: 'start', files: { 'README.md': 'widgets v1' } },
    { message: 'grow', files: { 'README.md': 'widgets v2' } },
  ]);

  const head = widgets.commits.at(-1);

  invariant(head !== undefined, 'the repo has commits');

  ctx.remotes.set('acme/widgets', widgets.path);

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [
        process.execPath,
        '-e',
        'process.stdout.write(require("fs").readFileSync("README.md", "utf8"))',
      ],
      env: () => ({}),
      outcome: (_folder, exit) =>
        Promise.resolve({
          result: { outcome: 'read', value: { code: exit.code, stdout: exit.stdout } },
        }),
    }),
  ]);

  const started = await port.start(
    buildMockStartRequest({
      context: { item: 'bx-1', title: 'Lint the parser', fields: { repo: 'acme/widgets' } },
    }),
  );

  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  expect(started).toStrictEqual({
    kind: 'started',
    session: 'at_1',
    recorded: { repo: 'acme/widgets', startCommit: head },
  });

  expect(reading).toStrictEqual({
    kind: 'done',
    outcome: 'read',
    value: { code: 0, stdout: 'widgets v2' },
    usage: { kind: 'unavailable' },
  });
});

test("it starts the worktree at the rerun's start commit", async () => {
  const ctx = setupTest();

  const widgets = await createGitRepo(ctx.gitEnv, [
    { message: 'start', files: { 'README.md': 'widgets v1' } },
    { message: 'grow', files: { 'README.md': 'widgets v2' } },
  ]);

  const [first] = widgets.commits;

  invariant(first !== undefined, 'the repo has commits');

  ctx.remotes.set('acme/widgets', widgets.path);

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [process.execPath, '-e', 'console.log("clean")'],
      env: () => ({}),
      outcome: () =>
        Promise.resolve({ result: { outcome: 'read', value: { code: 0, stdout: '' } } }),
    }),
  ]);

  await port.start(
    buildMockStartRequest({
      context: { item: 'bx-1', title: 'Lint the parser', fields: { repo: 'acme/widgets' } },
      rerun: { repo: 'acme/widgets', startCommit: first },
    }),
  );

  await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  const head = await readGitHead(getWorktreePath(ctx.root, 'at_1'), ctx.gitEnv);

  expect(head).toBe(first);
});

test("it runs the command in the repo's worktree when root is a relative path", async () => {
  const ctx = setupTest();

  const widgets = await createGitRepo(ctx.gitEnv, [
    { message: 'start', files: { 'README.md': 'widgets v1' } },
  ]);

  const plugin = workerProcess(
    {
      root: path.relative(process.cwd(), ctx.root),
      processes: [
        hostProcess(ctx.lint, {
          command: () => [
            process.execPath,
            '-e',
            'process.stdout.write(require("fs").readFileSync("README.md", "utf8"))',
          ],
          env: () => ({}),
          outcome: (_folder, exit) =>
            Promise.resolve({
              result: { outcome: 'read', value: { code: exit.code, stdout: exit.stdout } },
            }),
        }),
      ],
    },
    { ...ctx.dependencies, toRemoteURL: () => widgets.path },
  );

  const port = plugin.hosts['proc'];

  invariant(port, 'the plug-in hosts proc');

  await port.start(
    buildMockStartRequest({
      context: { item: 'bx-1', title: 'Lint the parser', fields: { repo: 'acme/widgets' } },
    }),
  );

  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  expect(reading).toStrictEqual({
    kind: 'done',
    outcome: 'read',
    value: { code: 0, stdout: 'widgets v1' },
    usage: { kind: 'unavailable' },
  });
});

test('it runs the command in an empty folder for a run with no repo', async () => {
  const ctx = setupTest();

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [process.execPath, '-e', 'console.log(require("fs").readdirSync(".").length)'],
      env: () => ({}),
      outcome: (_folder, exit) =>
        Promise.resolve({
          result: { outcome: 'read', value: { code: exit.code, stdout: exit.stdout } },
        }),
    }),
  ]);

  await port.start(buildMockStartRequest());

  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  expect(reading).toStrictEqual({
    kind: 'done',
    outcome: 'read',
    value: { code: 0, stdout: '0\n' },
    usage: { kind: 'unavailable' },
  });
});

test('it kills the command on stop and reads the attempt as failed', async () => {
  const ctx = setupTest();
  const pidPath = path.join(getWorktreePath(ctx.root, 'at_1'), 'pid');

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [
        process.execPath,
        '-e',
        'require("fs").writeFileSync("pid", String(process.pid)); setInterval(() => {}, 1000)',
      ],
      env: () => ({}),
      outcome: () =>
        Promise.resolve({ result: { outcome: 'read', value: { code: 0, stdout: '' } } }),
    }),
  ]);

  await port.start(buildMockStartRequest());

  const pid = await waitFor(() => {
    const written = Number(readFileSync(pidPath, 'utf8'));

    invariant(written > 0, 'the command has not written its pid yet');

    return written;
  });

  const stopped = await port.stop({ attemptId: 'at_1', session: 'at_1' });
  const reading = await port.read({ attemptId: 'at_1', session: 'at_1' });

  expect(stopped).toBe('stopped');

  expect(reading).toStrictEqual({
    kind: 'failed',
    reason: 'the attempt was stopped',
    usage: { kind: 'unavailable' },
  });

  await waitFor(() => {
    expect(() => process.kill(pid, 0)).toThrow();
  });
});

test('it kills the processes the command started on stop', async () => {
  const ctx = setupTest();
  const pidsPath = path.join(getWorktreePath(ctx.root, 'at_1'), 'pids');

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [
        process.execPath,
        '-e',
        [
          'const worker = require("child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "inherit" });',
          'require("fs").writeFileSync("pids", process.pid + " " + worker.pid);',
          'setInterval(() => {}, 1000);',
        ].join(' '),
      ],
      env: () => ({}),
      outcome: () =>
        Promise.resolve({ result: { outcome: 'read', value: { code: 0, stdout: '' } } }),
    }),
  ]);

  await port.start(buildMockStartRequest());

  const [command, worker] = await waitFor(() => {
    const written = readFileSync(pidsPath, 'utf8').split(' ').map(Number);

    invariant(written.length === 2, 'the command has not written its pids yet');

    return written;
  });

  invariant(command !== undefined && worker !== undefined, 'the command wrote two pids');

  await port.stop({ attemptId: 'at_1', session: 'at_1' });

  await waitFor(() => {
    expect(() => process.kill(command, 0)).toThrow();
    expect(() => process.kill(worker, 0)).toThrow();
  });
});

test('it reads the outcome of a command that exits while a process it started holds its output open', async () => {
  const ctx = setupTest();
  const pidsPath = path.join(getWorktreePath(ctx.root, 'at_1'), 'pids');

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [
        process.execPath,
        '-e',
        [
          'const worker = require("child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "inherit" });',
          'require("fs").writeFileSync("pids", String(worker.pid));',
          'console.log("clean");',
          'process.exit(0);',
        ].join(' '),
      ],
      env: () => ({}),
      outcome: (_folder, exit) =>
        Promise.resolve({
          result: { outcome: 'read', value: { code: exit.code, stdout: exit.stdout } },
        }),
    }),
  ]);

  await port.start(buildMockStartRequest());

  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  const worker = Number(readFileSync(pidsPath, 'utf8'));

  expect(reading).toStrictEqual({
    kind: 'done',
    outcome: 'read',
    value: { code: 0, stdout: 'clean\n' },
    usage: { kind: 'unavailable' },
  });

  await waitFor(() => {
    expect(() => process.kill(worker, 0)).toThrow();
  });
});

test('it sends no signal on forget after the command has ended', async () => {
  const ctx = setupTest();

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [process.execPath, '-e', 'console.log("clean")'],
      env: () => ({}),
      outcome: () =>
        Promise.resolve({ result: { outcome: 'read', value: { code: 0, stdout: '' } } }),
    }),
  ]);

  await port.start(buildMockStartRequest());
  await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  const kill = spyOn(process, 'kill');

  onTestFinished(() => {
    kill.mockRestore();
  });

  await port.forget({ attemptId: 'at_1', session: 'at_1' });

  expect(kill).not.toHaveBeenCalled();
});

test('it fails the attempt when a signal ends the command', async () => {
  const ctx = setupTest();

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [process.execPath, '-e', 'process.kill(process.pid, "SIGKILL")'],
      env: () => ({}),
      outcome: () =>
        Promise.resolve({ result: { outcome: 'read', value: { code: 0, stdout: '' } } }),
    }),
  ]);

  await port.start(buildMockStartRequest());

  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  expect(reading).toStrictEqual({
    kind: 'failed',
    reason: 'the command ended on the signal SIGKILL',
    usage: { kind: 'unavailable' },
  });
});

test("it removes the attempt's folder on forget", async () => {
  const ctx = setupTest();

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [process.execPath, '-e', 'console.log("clean")'],
      env: () => ({}),
      outcome: () =>
        Promise.resolve({ result: { outcome: 'read', value: { code: 0, stdout: '' } } }),
    }),
  ]);

  await port.start(buildMockStartRequest());
  await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  const forgotten = await port.forget({ attemptId: 'at_1', session: 'at_1' });

  expect(forgotten).toBe('forgotten');
  expect(existsSync(getWorktreePath(ctx.root, 'at_1'))).toBe(false);
});

test('it refuses a start whose process the plug-in does not host', async () => {
  const ctx = setupTest();
  const port = ctx.buildPort([]);

  const started = await port.start(buildMockStartRequest({ function: 'format' }));

  expect(started).toStrictEqual({
    kind: 'refused',
    cause: 'other',
    reason: 'the server hosts no process format',
  });
});

test('it starts nothing for a second start of the same attempt', async () => {
  const ctx = setupTest();
  let commandCalls = 0;

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => {
        commandCalls += 1;

        return [process.execPath, '-e', 'console.log("clean")'];
      },
      env: () => ({}),
      outcome: () =>
        Promise.resolve({ result: { outcome: 'read', value: { code: 0, stdout: '' } } }),
    }),
  ]);

  await port.start(buildMockStartRequest());

  const second = await port.start(buildMockStartRequest());

  expect(second).toStrictEqual({ kind: 'started', session: 'at_1', recorded: {} });
  expect(commandCalls).toBe(1);
});

test('it refuses a start whose repo is not an owner/name pair', async () => {
  const ctx = setupTest();

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [process.execPath, '-e', 'console.log("clean")'],
      env: () => ({}),
      outcome: () =>
        Promise.resolve({ result: { outcome: 'read', value: { code: 0, stdout: '' } } }),
    }),
  ]);

  const started = await port.start(
    buildMockStartRequest({
      context: { item: 'bx-1', title: 'Lint the parser', fields: { repo: '../outside' } },
    }),
  );

  expect(started).toStrictEqual({
    kind: 'refused',
    cause: 'other',
    reason: 'the repo ../outside is not an owner/name pair',
  });
});

test('it refuses a start whose command cannot be found', async () => {
  const ctx = setupTest();

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => ['/tmp/boxxy-test/missing-lint'],
      env: () => ({}),
      outcome: () =>
        Promise.resolve({ result: { outcome: 'read', value: { code: 0, stdout: '' } } }),
    }),
  ]);

  const started = await port.start(buildMockStartRequest());

  expect(started).toStrictEqual({ kind: 'refused', cause: 'other', reason: expect.any(String) });
});

test('it fails the attempt with the message of an outcome that throws', async () => {
  const ctx = setupTest();

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [process.execPath, '-e', 'console.log("clean")'],
      env: () => ({}),
      outcome: () => Promise.reject(new Error('the lint report is missing')),
    }),
  ]);

  await port.start(buildMockStartRequest());

  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  expect(reading).toStrictEqual({
    kind: 'failed',
    reason: 'the lint report is missing',
    usage: { kind: 'unavailable' },
  });
});

test('it fails the attempt when an outcome throws a value with no string form', async () => {
  const ctx = setupTest();

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => [process.execPath, '-e', 'console.log("clean")'],
      env: () => ({}),
      outcome: () => {
        throw Object.create(null);
      },
    }),
  ]);

  await port.start(buildMockStartRequest());

  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  expect(reading).toStrictEqual({
    kind: 'failed',
    reason: 'a thrown value with no string form',
    usage: { kind: 'unavailable' },
  });
});

test('it lists each body under its process name', () => {
  const ctx = setupTest();

  const body = hostProcess(ctx.lint, {
    command: () => ['lint'],
    env: () => ({}),
    outcome: () => Promise.resolve({ result: { outcome: 'read', value: { code: 0, stdout: '' } } }),
  });

  const plugin = workerProcess({ root: ctx.root, processes: [body] }, ctx.dependencies);

  expect(plugin.processes).toStrictEqual({ lint: body });
});

test('it throws when two bodies share a process name', () => {
  const ctx = setupTest();

  const first = hostProcess(ctx.lint, {
    command: () => ['lint'],
    env: () => ({}),
    outcome: () => Promise.resolve({ result: { outcome: 'read', value: { code: 0, stdout: '' } } }),
  });

  const second = hostProcess(ctx.lint, {
    command: () => ['lint', '--strict'],
    env: () => ({}),
    outcome: () => Promise.resolve({ result: { outcome: 'read', value: { code: 1, stdout: '' } } }),
  });

  expect(() =>
    workerProcess({ root: ctx.root, processes: [first, second] }, ctx.dependencies),
  ).toThrow('the processes list two bodies for the process lint');
});

test('it starts the command through the spawn it is given, in its own process group', async () => {
  const ctx = setupTest();

  const widgets = await createGitRepo(ctx.gitEnv, [
    { message: 'start', files: { 'README.md': 'widgets v1' } },
  ]);

  ctx.remotes.set('acme/widgets', widgets.path);

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => ['fake-lint', '--strict'],
      env: () => ({ LINT_LEVEL: 'high' }),
      outcome: (_folder, exit) =>
        Promise.resolve({
          result: { outcome: 'read', value: { code: exit.code, stdout: exit.stdout } },
        }),
    }),
  ]);

  const started = await port.start(
    buildMockStartRequest({
      context: { item: 'bx-1', title: 'Lint the parser', fields: { repo: 'acme/widgets' } },
    }),
  );

  const reading = await ctx.readEnd(port, { attemptId: 'at_1', session: 'at_1' });

  expect({ started: started.kind, faked: ctx.faked, reading }).toStrictEqual({
    started: 'started',
    faked: [
      {
        argv: ['fake-lint', '--strict'],
        options: {
          cwd: getWorktreePath(ctx.root, 'at_1'),
          env: { LINT_LEVEL: 'high' },
          detached: true,
        },
      },
    ],
    reading: {
      kind: 'done',
      outcome: 'read',
      value: { code: 2, stdout: '3 problems\n' },
      usage: { kind: 'unavailable' },
    },
  });
});

test('it runs no command for an attempt stopped while it starts', async () => {
  const ctx = setupTest();

  const port = ctx.buildPort([
    hostProcess(ctx.lint, {
      command: () => ['fake-lint'],
      env: () => ({}),
      outcome: () =>
        Promise.resolve({ result: { outcome: 'read', value: { code: 0, stdout: '' } } }),
    }),
  ]);

  const starting = port.start(
    buildMockStartRequest({
      context: { item: 'bx-1', title: 'Lint the parser', fields: {} },
    }),
  );

  const stopped = await port.stop({ attemptId: 'at_1', session: null });
  const started = await starting;

  expect({ stopped, started, faked: ctx.faked }).toStrictEqual({
    stopped: 'stopped',
    started: { kind: 'refused', cause: 'other', reason: 'the attempt was stopped' },
    faked: [],
  });
});
