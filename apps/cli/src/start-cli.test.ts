import { expect, test } from 'bun:test';
import path from 'node:path';
import { contract } from '@boxxy/contract';
import { ORPCError, implement } from '@orpc/server';
import { createTempDir } from '@zgeoff/testing/fs';
import { startCLI } from './start-cli.ts';
import { startStandInServer } from './test-utils/start-stand-in-server.ts';

function setupTest() {
  const root = createTempDir('boxxy-cli').path;

  const run = async (argv: readonly string[], serverURL: string | null) => {
    let stdout = '';
    let stderr = '';

    const exitCode = await startCLI({
      argv,
      version: '0.0.0',
      root,
      serverURL,
      fetch,
      io: {
        writeStdout: (text) => {
          stdout += text;
        },
        writeStderr: (text) => {
          stderr += text;
        },
        readTextFile: (file) => Bun.file(file).text(),
      },
    });

    return { exitCode, stdout, stderr };
  };

  return { root, run };
}

test('it fails the check of a deployment whose recipe runs a function no plug-in declares', async () => {
  const ctx = setupTest();

  await Bun.write(
    path.join(ctx.root, 'deployment.ts'),
    [
      "import { z } from 'zod';",
      "import { defineDeployment, defineFunction, definePlugin, definePool, defineRecipe, defineStep, fn } from '@boxxy/kit';",
      "const summarise = defineStep({ name: 'summarise', input: z.object({ text: z.string() }), outcomes: { summarised: z.object({ summary: z.string() }) } });",
      "const shorten = defineFunction({ name: 'shorten', step: summarise, settings: z.object({}) });",
      "const notes = definePlugin({ name: 'notes', steps: [summarise] });",
      "const recipe = defineRecipe(summarise, { name: 'summarise-v1', worker: fn(shorten), settings: {}, attempts: 1, timeoutMinutes: null });",
      "export default defineDeployment({ plugins: [notes], recipes: [recipe], limits: [], pools: [definePool({ name: 'all', takes: {}, order: () => [] })] });",
    ].join('\n'),
  );

  const result = await ctx.run(['check'], null);

  expect({ ...result, stdout: JSON.parse(result.stdout) }).toStrictEqual({
    exitCode: 1,
    stdout: {
      version: expect.stringMatching(/^[0-9a-f]{64}$/u),
      faults: [{ kind: 'unknown-function', recipe: 'summarise-v1', function: 'shorten' }],
      bindings: [],
    },
    stderr: '',
  });
});

test('it passes the check of a deployment whose plug-in declares the function its recipe runs', async () => {
  const ctx = setupTest();

  await Bun.write(
    path.join(ctx.root, 'deployment.ts'),
    [
      "import { z } from 'zod';",
      "import { defineDeployment, defineFunction, definePlugin, definePool, defineRecipe, defineStep, fn } from '@boxxy/kit';",
      "const summarise = defineStep({ name: 'summarise', input: z.object({ text: z.string() }), outcomes: { summarised: z.object({ summary: z.string() }) } });",
      "const shorten = defineFunction({ name: 'shorten', step: summarise, settings: z.object({}) });",
      "const notes = definePlugin({ name: 'notes', steps: [summarise], functions: [shorten] });",
      "const recipe = defineRecipe(summarise, { name: 'summarise-v1', worker: fn(shorten), settings: {}, attempts: 1, timeoutMinutes: null });",
      "export default defineDeployment({ plugins: [notes], recipes: [recipe], limits: [], pools: [definePool({ name: 'all', takes: {}, order: () => [] })] });",
    ].join('\n'),
  );

  const result = await ctx.run(['check'], null);

  expect({ ...result, stdout: JSON.parse(result.stdout) }).toStrictEqual({
    exitCode: 0,
    stdout: {
      version: expect.stringMatching(/^[0-9a-f]{64}$/u),
      faults: [],
      bindings: [],
    },
    stderr: '',
  });
});

test('it reports a working tree that fails to build as a fault of the check', async () => {
  const ctx = setupTest();

  await Bun.write(path.join(ctx.root, 'notes.md'), 'A deployment with no entry file.');

  const result = await ctx.run(['check'], null);

  expect({ ...result, stdout: JSON.parse(result.stdout) }).toStrictEqual({
    exitCode: 1,
    stdout: {
      version: null,
      faults: [
        { kind: 'build-failed', messages: ["the deployment's files have no deployment.ts"] },
      ],
      bindings: [],
    },
    stderr: '',
  });
});

test('it prints the hash of the build of the working tree', async () => {
  const ctx = setupTest();

  await Bun.write(
    path.join(ctx.root, 'deployment.ts'),
    [
      "import { defineDeployment, definePool } from '@boxxy/kit';",
      "export default defineDeployment({ plugins: [], limits: [], pools: [definePool({ name: 'all', takes: {}, order: () => [] })] });",
    ].join('\n'),
  );

  const result = await ctx.run(['build'], null);

  expect({ ...result, stdout: JSON.parse(result.stdout) }).toStrictEqual({
    exitCode: 0,
    stdout: { version: expect.stringMatching(/^[0-9a-f]{64}$/u) },
    stderr: '',
  });
});

test('it refuses to build a working tree with no entry file, and names the check as the next command', async () => {
  const ctx = setupTest();

  await Bun.write(path.join(ctx.root, 'notes.md'), 'A deployment with no entry file.');

  const result = await ctx.run(['build'], null);

  expect({ ...result, stderr: JSON.parse(result.stderr) }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: {
      error: {
        code: 'build_failed',
        message: 'The deployment files fail to build.',
        next: 'boxxy check',
        family: 'usage',
      },
    },
  });
});

test('it prints the runs whose wanted keys the working tree would change, from the server plan', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    deployment: {
      plan: implement(contract).deployment.plan.handler((options) => ({
        version: 'b3a9',
        evaluated: { open: 2, ended: options.input.sample },
        changed: [
          { item: 'item-388', wanted: { before: ['review/2'], after: ['review/2', 'verify/2'] } },
        ],
        verdicts: [],
        unread: [],
        inputs: [],
        faults: [],
      })),
    },
  });

  await Bun.write(path.join(ctx.root, 'deployment.ts'), 'export default {};');

  const result = await ctx.run(['plan', '--human', '--sample', '5'], server.url);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: 'item-388: review/2 -> review/2, verify/2\n',
    stderr: '',
  });
});

test('it sends the server plan the working tree files and prints the plan as JSON', async () => {
  const ctx = setupTest();
  const received: unknown[] = [];

  const server = startStandInServer({
    deployment: {
      plan: implement(contract).deployment.plan.handler((options) => {
        received.push(options.input);

        return {
          version: 'b3a9',
          evaluated: { open: 2, ended: 0 },
          changed: [{ item: 'item-388', wanted: { before: ['review/2'], after: [] } }],
          verdicts: [],
          unread: [],
          inputs: [],
          faults: [],
        };
      }),
    },
  });

  await Bun.write(path.join(ctx.root, 'deployment.ts'), 'export default {};');
  await Bun.write(path.join(ctx.root, 'prompts/review.md'), 'Review the change.');
  await Bun.write(path.join(ctx.root, 'node_modules/zod/index.js'), 'module.exports = {};');

  const result = await ctx.run(['plan', '--sample', '0'], server.url);

  expect({ ...result, stdout: JSON.parse(result.stdout), received }).toStrictEqual({
    exitCode: 0,
    stdout: {
      version: 'b3a9',
      evaluated: { open: 2, ended: 0 },
      changed: [{ item: 'item-388', wanted: { before: ['review/2'], after: [] } }],
      verdicts: [],
      unread: [],
      inputs: [],
      faults: [],
    },
    stderr: '',
    received: [
      {
        files: { 'deployment.ts': 'export default {};', 'prompts/review.md': 'Review the change.' },
        sample: 0,
      },
    ],
  });
});

test('it prints a declared error from the server with its next command, and exits with its family code', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    item: {
      why: implement(contract).item.why.handler(() => {
        throw new ORPCError('item_not_found', { message: 'No item has the key item-9.' });
      }),
    },
  });

  const result = await ctx.run(['why', 'item-9'], server.url);

  expect({ ...result, stderr: JSON.parse(result.stderr) }).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: {
      error: {
        code: 'item_not_found',
        message: 'No item has the key item-9.',
        next: 'boxxy item list',
        family: 'refused',
      },
    },
  });
});

test.each([
  [
    'draft put --base-commit 4be1c0de',
    (record: (input: unknown) => void) => ({
      draft: {
        put: implement(contract).draft.put.handler((options) => {
          record(options.input);

          return { draft: 'd_7c1e', version: 'b3a9', expiresAt: '2026-03-03T10:15:00Z' };
        }),
      },
    }),
    { files: { 'deployment.ts': 'export default {};' }, baseCommit: '4be1c0de' },
    { draft: 'd_7c1e', version: 'b3a9', expiresAt: '2026-03-03T10:15:00Z' },
  ],
  [
    'draft list',
    (record: (input: unknown) => void) => ({
      draft: {
        list: implement(contract).draft.list.handler((options) => {
          record(options.input);

          return { drafts: [] };
        }),
      },
    }),
    {},
    { drafts: [] },
  ],
  [
    'history pull item-412',
    (record: (input: unknown) => void) => ({
      history: {
        pull: implement(contract).history.pull.handler((options) => {
          record(options.input);

          return {
            item: { key: 'item-412', type: 'bug', title: 'Retry the upload', body: '', fields: {} },
            entries: [],
          };
        }),
      },
    }),
    { item: 'item-412' },
    {
      item: { key: 'item-412', type: 'bug', title: 'Retry the upload', body: '', fields: {} },
      entries: [],
    },
  ],
  [
    'try --draft d_7c1e --from item-412 --at build/1',
    (record: (input: unknown) => void) => ({
      try: {
        file: implement(contract).try.file.handler((options) => {
          record(options.input);

          return { try: 't_91c2', item: 'try/t_91c2' };
        }),
      },
    }),
    { draft: 'd_7c1e', from: 'item-412', at: 'build/1' },
    { try: 't_91c2', item: 'try/t_91c2' },
  ],
  [
    'why item-388',
    (record: (input: unknown) => void) => ({
      item: {
        why: implement(contract).item.why.handler((options) => {
          record(options.input);

          return {
            version: 'b3a9',
            flow: 'build',
            trigger: 91_822,
            reads: [],
            verdict: { kind: 'waiting' },
            awaits: [],
            wanted: [],
          };
        }),
      },
    }),
    { item: 'item-388' },
    {
      version: 'b3a9',
      flow: 'build',
      trigger: 91_822,
      reads: [],
      verdict: { kind: 'waiting' },
      awaits: [],
      wanted: [],
    },
  ],
])(
  'it sends `boxxy %s` to its procedure on the server, and prints the answer',
  async (command, buildRouter, input, output) => {
    const ctx = setupTest();
    const received: unknown[] = [];

    const standIn = startStandInServer(
      buildRouter((value) => {
        received.push(value);
      }),
    );

    await Bun.write(path.join(ctx.root, 'deployment.ts'), 'export default {};');

    const result = await ctx.run(command.split(' '), standIn.url);

    expect({ ...result, stdout: JSON.parse(result.stdout), received }).toStrictEqual({
      exitCode: 0,
      stdout: output,
      stderr: '',
      received: [input],
    });
  },
);

test('it exits with the usage code when the server refuses the plan with build_failed', async () => {
  const ctx = setupTest();

  const standIn = startStandInServer({
    deployment: {
      plan: implement(contract).deployment.plan.handler((options) => {
        throw options.errors.build_failed({ message: 'The deployment files fail to build.' });
      }),
    },
  });

  await Bun.write(path.join(ctx.root, 'deployment.ts'), 'export default {};');

  const result = await ctx.run(['plan'], standIn.url);

  expect({ ...result, stderr: JSON.parse(result.stderr) }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: {
      error: {
        code: 'build_failed',
        message: 'The deployment files fail to build.',
        next: 'boxxy check',
        family: 'usage',
      },
    },
  });
});

test('it refuses a server command when the server URL is not set', async () => {
  const ctx = setupTest();

  const result = await ctx.run(['why', 'item-9'], null);

  expect({ ...result, stderr: JSON.parse(result.stderr) }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: {
      error: {
        kind: 'usage',
        message: "Set BOXXY_URL to the server's origin, such as https://boxxy.example.",
      },
    },
  });
});
