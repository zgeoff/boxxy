import { expect, test } from 'bun:test';
import { mkdirSync } from 'node:fs';
import { mkdir, symlink } from 'node:fs/promises';
import path from 'node:path';
import { contract } from '@boxxy/contract';
import { ORPCError, implement } from '@orpc/server';
import { createTempDir } from '@zgeoff/testing/fs';
import { startCLI } from './start-cli.ts';
import { startStandInServer } from './test-utils/start-stand-in-server.ts';

function setupTest() {
  const root = path.join(createTempDir('boxxy-cli').path, 'deployment');

  mkdirSync(root);

  const interrupt = new AbortController();

  // the test presses Ctrl-C once stdout holds this many lines
  let linesBeforeInterrupt = Number.POSITIVE_INFINITY;

  const run = async (
    argv: readonly string[],
    serverURL: string | null,
    serverToken: string | null = null,
  ) => {
    let stdout = '';
    let stderr = '';

    const exitCode = await startCLI({
      argv,
      version: '0.0.0',
      root,
      serverURL,
      serverToken,
      fetch,
      io: {
        writeStdout: (text) => {
          stdout += text;

          if (stdout.split('\n').length - 1 >= linesBeforeInterrupt) {
            interrupt.abort();
          }
        },
        writeStderr: (text) => {
          stderr += text;
        },
        readTextFile: (file) => Bun.file(file).text(),
      },
      createInterruptSignal: () => interrupt.signal,
    });

    return { exitCode, stdout, stderr };
  };

  return {
    root,
    run,
    interruptAfterLines: (lines: number) => {
      linesBeforeInterrupt = lines;
    },
  };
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

  const stdout: unknown = JSON.parse(result.stdout);

  expect({ ...result, stdout }).toStrictEqual({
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

  const stdout: unknown = JSON.parse(result.stdout);

  expect({ ...result, stdout }).toStrictEqual({
    exitCode: 0,
    stdout: {
      version: expect.stringMatching(/^[0-9a-f]{64}$/u),
      faults: [],
      bindings: [],
    },
    stderr: '',
  });
});

test('it lists the reporter bindings of a deployment whose check finds a fault', async () => {
  const ctx = setupTest();

  await Bun.write(
    path.join(ctx.root, 'deployment.ts'),
    [
      "import { z } from 'zod';",
      "import { defineDeployment, defineFlow, definePlugin, definePool, end } from '@boxxy/kit';",
      "const chat = { name: 'chat', settings: z.object({}) };",
      "const land = defineFlow({ name: 'land', input: z.object({}), steps: {}, recipes: {}, reports: { landed: z.object({}) }, reporters: { landed: { via: chat, settings: {} } }, run: () => end('landed') });",
      "const notes = definePlugin({ name: 'notes', reporters: [chat] });",
      "const all = definePool({ name: 'all', takes: {}, order: () => [] });",
      "const rest = definePool({ name: 'all', takes: {}, order: () => [] });",
      'export default defineDeployment({ plugins: [notes], flows: [land], limits: [], pools: [all, rest] });',
    ].join('\n'),
  );

  const result = await ctx.run(['check'], null);

  const stdout: unknown = JSON.parse(result.stdout);

  expect({ ...result, stdout }).toStrictEqual({
    exitCode: 1,
    stdout: {
      version: expect.stringMatching(/^[0-9a-f]{64}$/u),
      faults: [{ kind: 'duplicate', of: 'pool', name: 'all' }],
      bindings: [{ flow: 'land', report: 'landed', reporter: 'chat' }],
    },
    stderr: '',
  });
});

test('it reports a working tree that fails to build as a fault of the check', async () => {
  const ctx = setupTest();

  await Bun.write(path.join(ctx.root, 'notes.md'), 'A deployment with no entry file.');

  const result = await ctx.run(['check'], null);

  const stdout: unknown = JSON.parse(result.stdout);

  expect({ ...result, stdout }).toStrictEqual({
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

  const stdout: unknown = JSON.parse(result.stdout);

  expect({ ...result, stdout }).toStrictEqual({
    exitCode: 0,
    stdout: { version: expect.stringMatching(/^[0-9a-f]{64}$/u) },
    stderr: '',
  });
});

test('it refuses to build a working tree with no entry file, and names the check as the next command', async () => {
  const ctx = setupTest();

  await Bun.write(path.join(ctx.root, 'notes.md'), 'A deployment with no entry file.');

  const result = await ctx.run(['build'], null);

  const stderr: unknown = JSON.parse(result.stderr);

  expect({ ...result, stderr }).toStrictEqual({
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
    stdout: [
      'The plan of version b3a9 evaluated 2 open and 5 ended items.',
      'Wanted runs, before -> after:',
      '  item-388: review/2 -> review/2, verify/2',
      '',
    ].join('\n'),
    stderr: '',
  });
});

test('it prints every list of the server plan that holds anything, faults included, for a person', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    deployment: {
      plan: implement(contract).deployment.plan.handler(() => ({
        version: 'b3a9',
        evaluated: { open: 3, ended: 0 },
        changed: [],
        verdicts: [
          {
            item: 'item-120',
            before: { kind: 'waiting' },
            after: { kind: 'end', reason: 'declined' },
          },
        ],
        unread: [{ item: 'item-391', key: 'lint/1' }],
        inputs: [{ item: 'item-402', key: 'build/2', paths: ['testPlan'] }],
        faults: [{ item: 'item-9', fault: { kind: 'threw', message: 'no such field' } }],
      })),
    },
  });

  await Bun.write(path.join(ctx.root, 'deployment.ts'), 'export default {};');

  const result = await ctx.run(['plan', '--human'], server.url);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: [
      'The plan of version b3a9 evaluated 3 open and 0 ended items.',
      'The working tree changes no wanted runs.',
      'Verdicts, before -> after:',
      '  item-120: {"kind":"waiting"} -> {"kind":"end","reason":"declined"}',
      'Runs going, or results kept, under a key the flow never reads:',
      '  item-391: lint/1',
      'Runs not yet claimed whose input differs:',
      '  item-402 build/2: testPlan',
      'Evaluations that threw or passed the time limit:',
      '  item-9: {"kind":"threw","message":"no such field"}',
      '',
    ].join('\n'),
    stderr: '',
  });
});

test('it leaves the files git ignores out of the files it sends the server plan', async () => {
  const ctx = setupTest();
  const received: unknown[] = [];

  const server = startStandInServer({
    deployment: {
      plan: implement(contract).deployment.plan.handler((options) => {
        received.push(options.input.files);

        return {
          version: 'b3a9',
          evaluated: { open: 0, ended: 0 },
          changed: [],
          verdicts: [],
          unread: [],
          inputs: [],
          faults: [],
        };
      }),
    },
  });

  Bun.spawnSync(['git', 'init', '--quiet'], { cwd: ctx.root });

  await Bun.write(path.join(ctx.root, '.gitignore'), 'secrets.env\nbuild/\n');
  await Bun.write(path.join(ctx.root, 'deployment.ts'), 'export default {};');
  await Bun.write(path.join(ctx.root, 'secrets.env'), 'API_KEY=invented-value');
  await Bun.write(path.join(ctx.root, 'build/out.js'), 'module.exports = {};');

  const result = await ctx.run(['plan'], server.url);

  expect({ exitCode: result.exitCode, received }).toStrictEqual({
    exitCode: 0,
    received: [{ 'deployment.ts': 'export default {};' }],
  });
});

test('it leaves a symlink out of the files it sends the server plan', async () => {
  const ctx = setupTest();
  const outside = createTempDir('boxxy-cli-outside').path;
  const received: unknown[] = [];

  const server = startStandInServer({
    deployment: {
      plan: implement(contract).deployment.plan.handler((options) => {
        received.push(options.input.files);

        return {
          version: 'b3a9',
          evaluated: { open: 0, ended: 0 },
          changed: [],
          verdicts: [],
          unread: [],
          inputs: [],
          faults: [],
        };
      }),
    },
  });

  Bun.spawnSync(['git', 'init', '--quiet'], { cwd: ctx.root });

  await Bun.write(path.join(ctx.root, '.gitignore'), 'secrets.env\n');
  await Bun.write(path.join(ctx.root, 'deployment.ts'), 'export default {};');
  await Bun.write(path.join(ctx.root, 'secrets.env'), 'API_KEY=invented-value');
  await Bun.write(path.join(outside, 'token.txt'), 'invented-token');

  await symlink(path.join(ctx.root, 'secrets.env'), path.join(ctx.root, 'settings.env'));
  await symlink(path.join(outside, 'token.txt'), path.join(ctx.root, 'token.txt'));

  const result = await ctx.run(['plan'], server.url);

  expect({ exitCode: result.exitCode, received }).toStrictEqual({
    exitCode: 0,
    received: [{ 'deployment.ts': 'export default {};' }],
  });
});

test('it sends the server the caller token as a bearer token', async () => {
  const ctx = setupTest();
  const authorizations: (string | null)[] = [];

  const server = startStandInServer(
    {
      draft: { list: implement(contract).draft.list.handler(() => ({ drafts: [] })) },
    },
    (request) => {
      authorizations.push(request.headers.get('authorization'));
    },
  );

  const result = await ctx.run(['draft', 'list'], server.url, 'invented-token');

  expect({ ...result, authorizations }).toStrictEqual({
    exitCode: 0,
    stdout: '{"drafts":[]}\n',
    stderr: '',
    authorizations: ['Bearer invented-token'],
  });
});

test('it prints help in a working tree whose package.json is not JSON', async () => {
  const ctx = setupTest();

  await Bun.write(path.join(ctx.root, 'package.json'), '{');

  const result = await ctx.run(['--help'], null);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: expect.stringContaining('boxxy'),
    stderr: '',
  });
});

test('it says in the help of plan that the server refuses every plan', async () => {
  const ctx = setupTest();

  const result = await ctx.run(['plan', '--help'], null);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: expect.stringContaining('The server refuses every plan'),
    stderr: '',
  });
});

test('it says in the help of draft put that it sends the working tree, and names the local check', async () => {
  const ctx = setupTest();

  const result = await ctx.run(['draft', 'put', '--help'], null);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: expect.stringMatching(
      /^Sends the working tree's files to the server, .* Run boxxy check first/u,
    ),
    stderr: '',
  });
});

test('it calls the server in a working tree whose package.json is not JSON', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    draft: { list: implement(contract).draft.list.handler(() => ({ drafts: [] })) },
  });

  await Bun.write(path.join(ctx.root, 'package.json'), '{');

  const result = await ctx.run(['draft', 'list'], server.url);

  expect(result).toStrictEqual({ exitCode: 0, stdout: '{"drafts":[]}\n', stderr: '' });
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

  const stdout: unknown = JSON.parse(result.stdout);

  expect({ ...result, stdout, received }).toStrictEqual({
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

  const stderr: unknown = JSON.parse(result.stderr);

  expect({ ...result, stderr }).toStrictEqual({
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
    'draft put',
    ['draft', 'put'],
    (record: (input: unknown) => void) => ({
      draft: {
        put: implement(contract).draft.put.handler((options) => {
          record(options.input);

          return { draft: 'd_7c1e', version: 'b3a9', expiresAt: '2026-03-03T10:15:00Z' };
        }),
      },
    }),
    { files: { 'deployment.ts': 'export default {};' } },
    { draft: 'd_7c1e', version: 'b3a9', expiresAt: '2026-03-03T10:15:00Z' },
  ],
  [
    'draft list',
    ['draft', 'list'],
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
    'item types',
    ['item', 'types'],
    (record: (input: unknown) => void) => ({
      item: {
        types: implement(contract).item.types.handler((options) => {
          record(options.input);

          return {
            version: '9f2c',
            types: [{ name: 'idea', flow: 'idea', fields: { type: 'object', required: ['repo'] } }],
          };
        }),
      },
    }),
    {},
    {
      version: '9f2c',
      types: [{ name: 'idea', flow: 'idea', fields: { type: 'object', required: ['repo'] } }],
    },
  ],
  [
    'history pull',
    ['history', 'pull', 'item-412'],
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
    'auth passkey enroll',
    ['auth', 'passkey', 'enroll'],
    (record: (input: unknown) => void) => ({
      auth: {
        passkey: {
          enroll: implement(contract).auth.passkey.enroll.handler((options) => {
            record(options.input);

            return { token: 'tok_91', link: 'https://boxxy.example/enroll?token=tok_91' };
          }),
        },
      },
    }),
    {},
    { token: 'tok_91', link: 'https://boxxy.example/enroll?token=tok_91' },
  ],
  [
    'auth client add',
    [
      'auth',
      'client',
      'add',
      'Notes app',
      '--redirect-uri',
      'https://notes.example/callback',
      '--redirect-uri',
      'https://notes.example/other',
    ],
    (record: (input: unknown) => void) => ({
      auth: {
        client: {
          add: implement(contract).auth.client.add.handler((options) => {
            record(options.input);

            return { client: 'cl_3', name: 'Notes app' };
          }),
        },
      },
    }),
    {
      name: 'Notes app',
      redirectURIs: ['https://notes.example/callback', 'https://notes.example/other'],
    },
    { client: 'cl_3', name: 'Notes app' },
  ],
  [
    'auth client list',
    ['auth', 'client', 'list'],
    (record: (input: unknown) => void) => ({
      auth: {
        client: {
          list: implement(contract).auth.client.list.handler((options) => {
            record(options.input);

            return {
              clients: [
                {
                  client: 'cl_3',
                  name: 'Notes app',
                  redirectURIs: ['https://notes.example/callback'],
                  createdAt: '2026-03-03T10:15:00Z',
                },
              ],
            };
          }),
        },
      },
    }),
    {},
    {
      clients: [
        {
          client: 'cl_3',
          name: 'Notes app',
          redirectURIs: ['https://notes.example/callback'],
          createdAt: '2026-03-03T10:15:00Z',
        },
      ],
    },
  ],
  [
    'auth client remove',
    ['auth', 'client', 'remove', 'cl_3'],
    (record: (input: unknown) => void) => ({
      auth: {
        client: {
          remove: implement(contract).auth.client.remove.handler((options) => {
            record(options.input);

            return { removed: true };
          }),
        },
      },
    }),
    { client: 'cl_3' },
    { removed: true },
  ],
  [
    'auth grant list',
    ['auth', 'grant', 'list'],
    (record: (input: unknown) => void) => ({
      auth: {
        grant: {
          list: implement(contract).auth.grant.list.handler((options) => {
            record(options.input);

            return {
              grants: [
                {
                  grant: 'gr_8',
                  client: 'cl_3',
                  clientName: 'Notes app',
                  scopes: ['read', 'write'],
                  createdAt: '2026-03-03T10:15:00Z',
                  lastUsedAt: null,
                },
              ],
            };
          }),
        },
      },
    }),
    {},
    {
      grants: [
        {
          grant: 'gr_8',
          client: 'cl_3',
          clientName: 'Notes app',
          scopes: ['read', 'write'],
          createdAt: '2026-03-03T10:15:00Z',
          lastUsedAt: null,
        },
      ],
    },
  ],
  [
    'auth grant remove',
    ['auth', 'grant', 'remove', 'gr_8'],
    (record: (input: unknown) => void) => ({
      auth: {
        grant: {
          remove: implement(contract).auth.grant.remove.handler((options) => {
            record(options.input);

            return { revoked: true };
          }),
        },
      },
    }),
    { grant: 'gr_8' },
    { revoked: true },
  ],
  [
    'item file',
    [
      'item',
      'file',
      '--type',
      'bug',
      '--key',
      'upload-retry',
      '--title',
      'Retry the upload',
      '--fields',
      '{"repo":"widgets"}',
    ],
    (record: (input: unknown) => void) => ({
      item: {
        file: implement(contract).item.file.handler((options) => {
          record(options.input);

          return { item: 'item-412', filed: true };
        }),
      },
    }),
    { type: 'bug', key: 'upload-retry', title: 'Retry the upload', fields: { repo: 'widgets' } },
    { item: 'item-412', filed: true },
  ],
  [
    'item send',
    ['item', 'send', '--item', 'item-412', '--message', 'goAhead', '--value', '{"choice":"merge"}'],
    (record: (input: unknown) => void) => ({
      item: {
        send: implement(contract).item.send.handler((options) => {
          record(options.input);

          return { item: 'item-412', message: 'goAhead', sequence: 91_830 };
        }),
      },
    }),
    { item: 'item-412', message: 'goAhead', value: { choice: 'merge' } },
    { item: 'item-412', message: 'goAhead', sequence: 91_830 },
  ],
  [
    'item get',
    ['item', 'get', 'item-412'],
    (record: (input: unknown) => void) => ({
      item: {
        get: implement(contract).item.get.handler((options) => {
          record(options.input);

          return {
            item: 'item-412',
            type: 'bug',
            title: 'Retry the upload',
            body: null,
            fields: {},
            live: true,
          };
        }),
      },
    }),
    { item: 'item-412' },
    {
      item: 'item-412',
      type: 'bug',
      title: 'Retry the upload',
      body: null,
      fields: {},
      live: true,
    },
  ],
  [
    'item list',
    ['item', 'list', '--type', 'bug', '--live'],
    (record: (input: unknown) => void) => ({
      item: {
        list: implement(contract).item.list.handler((options) => {
          record(options.input);

          return {
            items: [{ item: 'item-412', type: 'bug', title: 'Retry the upload', live: true }],
          };
        }),
      },
    }),
    { type: 'bug', live: true },
    { items: [{ item: 'item-412', type: 'bug', title: 'Retry the upload', live: true }] },
  ],
  [
    'item edit',
    ['item', 'edit', '--item', 'item-412', '--title', 'Retry the upload twice'],
    (record: (input: unknown) => void) => ({
      item: {
        edit: implement(contract).item.edit.handler((options) => {
          record(options.input);

          return { item: 'item-412', changed: ['title'] };
        }),
      },
    }),
    { item: 'item-412', title: 'Retry the upload twice' },
    { item: 'item-412', changed: ['title'] },
  ],
  [
    'item close',
    ['item', 'close', '--item', 'item-412', '--reason', 'The upload no longer fails.'],
    (record: (input: unknown) => void) => ({
      item: {
        close: implement(contract).item.close.handler((options) => {
          record(options.input);

          return { item: 'item-412' };
        }),
      },
    }),
    { item: 'item-412', reason: 'The upload no longer fails.' },
    { item: 'item-412' },
  ],
  [
    'run retry',
    ['run', 'retry', '--item', 'item-412', '--key', 'build/1'],
    (record: (input: unknown) => void) => ({
      run: {
        retry: implement(contract).run.retry.handler((options) => {
          record(options.input);

          return { item: 'item-412', key: 'build/1' };
        }),
      },
    }),
    { item: 'item-412', key: 'build/1' },
    { item: 'item-412', key: 'build/1' },
  ],
  [
    'run cancel',
    ['run', 'cancel', '--item', 'item-412', '--key', 'build/2'],
    (record: (input: unknown) => void) => ({
      run: {
        cancel: implement(contract).run.cancel.handler((options) => {
          record(options.input);

          return { item: 'item-412', key: 'build/2' };
        }),
      },
    }),
    { item: 'item-412', key: 'build/2' },
    { item: 'item-412', key: 'build/2' },
  ],
  [
    'versions put',
    [
      'versions',
      'put',
      '--commit',
      '4be1c0de',
      '--files',
      '{"deployment.ts":"export default {};"}',
    ],
    (record: (input: unknown) => void) => ({
      versions: {
        put: implement(contract).versions.put.handler((options) => {
          record(options.input);

          return { hash: 'b3a9', manifest: {} };
        }),
      },
    }),
    { commit: '4be1c0de', files: { 'deployment.ts': 'export default {};' } },
    { hash: 'b3a9', manifest: {} },
  ],
  [
    'why',
    ['why', 'item-388'],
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
            faults: [],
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
      faults: [],
    },
  ],
])('it sends `boxxy %s` to its procedure on the server, and prints the answer', async (...row) => {
  const [, argv, buildRouter, input, output] = row;
  const ctx = setupTest();
  const received: unknown[] = [];

  const standIn = startStandInServer(
    buildRouter((value) => {
      received.push(value);
    }),
  );

  await Bun.write(path.join(ctx.root, 'deployment.ts'), 'export default {};');

  const result = await ctx.run(argv, standIn.url);

  const stdout: unknown = JSON.parse(result.stdout);

  expect({ ...result, stdout, received }).toStrictEqual({
    exitCode: 0,
    stdout: output,
    stderr: '',
    received: [input],
  });
});

test.each([
  {
    form: 'a copy',
    argv: ['try', '--draft', 'd_7c1e', '--from', 'item-412', '--at', 'build/1'],
    input: { form: 'copy', draft: 'd_7c1e', from: 'item-412', at: 'build/1' },
  },
  {
    form: 'a new item',
    argv: [
      'try',
      '--draft',
      'd_7c1e',
      '--type',
      'bug',
      '--title',
      'Retry the upload',
      '--fields',
      '{"repo":"widgets"}',
    ],
    input: {
      form: 'fresh',
      draft: 'd_7c1e',
      type: 'bug',
      title: 'Retry the upload',
      body: undefined,
      fields: { repo: 'widgets' },
    },
  },
  {
    form: 'a new item with a body',
    argv: [
      'try',
      '--draft',
      'd_7c1e',
      '--type',
      'bug',
      '--title',
      'Retry the upload',
      '--body',
      'The upload stops at 99%.',
      '--fields',
      '{"repo":"widgets"}',
    ],
    input: {
      form: 'fresh',
      draft: 'd_7c1e',
      type: 'bug',
      title: 'Retry the upload',
      body: 'The upload stops at 99%.',
      fields: { repo: 'widgets' },
    },
  },
])('it sends `boxxy try` for $form to try.file, and prints the try', async (row) => {
  const ctx = setupTest();
  const received: unknown[] = [];

  const standIn = startStandInServer({
    try: {
      file: implement(contract).try.file.handler((options) => {
        received.push(options.input);

        return { try: 't_91c2', item: 'try/t_91c2' };
      }),
    },
  });

  const result = await ctx.run(row.argv, standIn.url);

  const stdout: unknown = JSON.parse(result.stdout);

  expect({ ...result, stdout, received }).toStrictEqual({
    exitCode: 0,
    stdout: { try: 't_91c2', item: 'try/t_91c2' },
    stderr: '',
    received: [row.input],
  });
});

test('it sends the server only the working tree files in the body of `boxxy draft put`', async () => {
  const ctx = setupTest();
  const bodies: Promise<unknown>[] = [];

  const standIn = startStandInServer(
    {
      draft: {
        put: implement(contract).draft.put.handler(() => ({
          draft: 'd_7c1e',
          version: 'b3a9',
          expiresAt: '2026-03-03T10:15:00Z',
        })),
      },
    },
    (request) => {
      bodies.push(request.clone().json());
    },
  );

  await Bun.write(path.join(ctx.root, 'deployment.ts'), 'export default {};');

  const result = await ctx.run(['draft', 'put'], standIn.url);

  const stdout: unknown = JSON.parse(result.stdout);

  expect({ ...result, stdout, bodies: await Promise.all(bodies) }).toStrictEqual({
    exitCode: 0,
    stdout: { draft: 'd_7c1e', version: 'b3a9', expiresAt: '2026-03-03T10:15:00Z' },
    stderr: '',
    bodies: [{ json: { files: { 'deployment.ts': 'export default {};' } } }],
  });
});

test.each([
  {
    repo: 'a worktree whose git folder is out of reach',
    breakRepo: (root: string) =>
      Bun.write(path.join(root, '.git'), 'gitdir: /tmp/boxxy-test-missing/worktrees/x\n'),
    reason: 'git could not list the files under',
  },
  {
    repo: 'a repo whose git folder is a link to a missing folder',
    breakRepo: (root: string) => symlink('/tmp/boxxy-test-missing', path.join(root, '.git')),
    reason: 'git could not list the files under',
  },
  {
    repo: 'a broken repo inside a whole one',
    breakRepo: async (root: string) => {
      Bun.spawnSync(['git', 'init', '--quiet'], { cwd: path.dirname(root) });

      await mkdir(path.join(root, '.git'));
    },
    reason: "git can't read the repo at",
  },
])('it sends nothing from $repo', async (row) => {
  const ctx = setupTest();
  let requests = 0;

  const standIn = startStandInServer({}, () => {
    requests += 1;
  });

  await Bun.write(path.join(ctx.root, 'deployment.ts'), 'export default 1;');
  await row.breakRepo(ctx.root);

  const result = await ctx.run(['draft', 'put'], standIn.url);

  expect({ ...result, requests }).toStrictEqual({
    exitCode: 4,
    stdout: '',
    stderr: expect.stringContaining(row.reason),
    requests: 0,
  });
});

test('it refuses `boxxy draft put --base-commit` as a usage error that names the flag', async () => {
  const ctx = setupTest();
  const received: unknown[] = [];

  const standIn = startStandInServer({
    draft: {
      put: implement(contract).draft.put.handler((options) => {
        received.push(options.input);

        return { draft: 'd_7c1e', version: 'b3a9', expiresAt: '2026-03-03T10:15:00Z' };
      }),
    },
  });

  await Bun.write(path.join(ctx.root, 'deployment.ts'), 'export default {};');

  const result = await ctx.run(['draft', 'put', '--base-commit', '4be1c0de'], standIn.url);

  const stderr: unknown = JSON.parse(result.stderr);

  expect({ ...result, stderr, received }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: {
      error: {
        kind: 'usage',
        message: '--base-commit: The command takes no such flag.',
        issues: [{ flag: '--base-commit', message: 'The command takes no such flag.' }],
      },
    },
    received: [],
  });
});

test('it gives a person the enrollment link and the token to enter in the browser, with --human', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    auth: {
      passkey: {
        enroll: implement(contract).auth.passkey.enroll.handler(() => ({
          token: 'tok_91',
          link: 'https://boxxy.example/enroll?token=tok_91',
        })),
      },
    },
  });

  const result = await ctx.run(['auth', 'passkey', 'enroll', '--human'], server.url);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout:
      'Enrollment link: https://boxxy.example/enroll?token=tok_91\nToken: tok_91\nOpen the link in your browser now and enter the token when it asks. The token enrolls one passkey and expires soon.\n',
    stderr: '',
  });
});

test('it exits with the refused code when a caller other than the owner manages the public door', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    auth: {
      grant: {
        list: implement(contract).auth.grant.list.handler((options) => {
          throw options.errors.owner_only();
        }),
      },
    },
  });

  const result = await ctx.run(['auth', 'grant', 'list'], server.url);

  const stderr: unknown = JSON.parse(result.stderr);

  expect({ exitCode: result.exitCode, stdout: result.stdout, stderr }).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: {
      error: {
        code: 'owner_only',
        message: "Only the owner manages the public door's sign-in.",
        next: 'boxxy --help',
        family: 'refused',
      },
    },
  });
});

test.each([
  { way: 'a positional', argv: ['try', 'get', 't_91c2'] },
  { way: '--input', argv: ['try', 'get', '--input', '{"try":"t_91c2"}'] },
])('it prints a try as its filed, settled, compared and state lines, from $way', async (row) => {
  const ctx = setupTest();

  const server = startStandInServer({
    try: {
      get: implement(contract).try.get.handler((options) => ({
        filed: {
          try: options.input.try,
          item: `try/${options.input.try}`,
          version: 'b3a9',
          from: 'item-412',
          at: 'build/1',
        },
        state: { live: true, verdict: { kind: 'waiting' } },
        settled: [
          {
            key: 'build/1',
            input: { spec: 'Fix the parser' },
            outcome: 'built',
            usage: { kind: 'unavailable' },
            minutes: 41,
          },
        ],
        compared: [
          {
            key: 'build/1',
            past: {
              input: { spec: 'Fix the parser' },
              outcome: 'built',
              usage: { kind: 'unavailable' },
              minutes: 63,
            },
            valueDiff: ['pullRequest.head'],
          },
        ],
      })),
    },
  });

  const result = await ctx.run(row.argv, server.url);

  expect({ ...result, stdout: result.stdout.split('\n') }).toStrictEqual({
    exitCode: 0,
    stdout: [
      '{"kind":"filed","try":"t_91c2","item":"try/t_91c2","version":"b3a9","from":"item-412","at":"build/1"}',
      '{"kind":"settled","key":"build/1","input":{"spec":"Fix the parser"},"outcome":"built","usage":{"kind":"unavailable"},"minutes":41}',
      '{"kind":"compared","key":"build/1","past":{"input":{"spec":"Fix the parser"},"outcome":"built","usage":{"kind":"unavailable"},"minutes":63},"valueDiff":["pullRequest.head"]}',
      '{"kind":"state","live":true,"verdict":{"kind":"waiting"}}',
      '',
    ],
    stderr: '',
  });
});

test('it shows running and queued steps with --human', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    item: {
      why: implement(contract).item.why.handler(() => ({
        version: 'def4',
        flow: 'essay',
        trigger: 12,
        reads: [],
        verdict: { kind: 'waiting' },
        awaits: [],
        wanted: [
          {
            key: 'draft/quick',
            state: 'going',
            pool: 'writing',
            ahead: null,
            limits: [],
            returned: null,
            returnedDetail: null,
            pausedUntil: null,
          },
          {
            key: 'draft/careful',
            state: 'wanted',
            pool: 'writing',
            ahead: 3,
            limits: [],
            returned: 'not-now',
            returnedDetail: 'the host is down',
            pausedUntil: null,
          },
        ],
        faults: [],
      })),
    },
  });

  const result = await ctx.run(['why', 'reefs', '--human'], server.url);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout:
      'essay · waiting\n\n  draft/quick     running\n  draft/careful   queued · 3 ahead · last returned not-now: the host is down\n',
    stderr: '',
  });
});

test('it compares a rerun with the original in seconds with --human', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    try: {
      get: implement(contract).try.get.handler(() => ({
        filed: { try: 't_23', item: 'try/t_23', version: 'def4', from: 'reefs', at: 'draft/quick' },
        state: { live: false, verdict: { kind: 'end', reason: 'drafted' } },
        settled: [
          {
            key: 'draft/quick',
            input: {},
            outcome: 'drafted',
            usage: { kind: 'unavailable' },
            minutes: 0.25,
          },
        ],
        compared: [
          {
            key: 'draft/quick',
            past: { input: {}, outcome: 'drafted', usage: { kind: 'unavailable' }, minutes: 0.75 },
            valueDiff: ['text'],
          },
        ],
      })),
    },
  });

  const result = await ctx.run(['try', 'get', 't_23', '--human'], server.url);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: [
      'reefs · draft/quick',
      '',
      '             Original    Try',
      '  Outcome    drafted     drafted',
      '  Duration   45s         15s',
      '',
      '  Changed    text',
      '',
    ].join('\n'),
    stderr: '',
  });
});

test('it shows a pending try before the first evaluation with --human', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    try: {
      get: implement(contract).try.get.handler((options) => ({
        filed: {
          try: options.input.try,
          item: `try/${options.input.try}`,
          version: 'b3a9',
          from: null,
          at: null,
        },
        state: { live: true, verdict: null },
        settled: [],
        compared: [],
      })),
    },
  });

  const result = await ctx.run(['try', 'get', 't_91c2', '--human'], server.url);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: 'try/t_91c2 · pending\n\n  No settled runs.\n',
    stderr: '',
  });
});

test('it prints a refused copy with the first key of the chain as the next command', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    try: {
      file: implement(contract).try.file.handler((options) => {
        throw options.errors.try_key_continues({
          message: "The run at build/2 continues build/1's session, which a copy can't carry.",
          data: { next: 'boxxy try --draft d_7c1e --from item-412 --at build/1' },
        });
      }),
    },
  });

  const result = await ctx.run(
    ['try', '--draft', 'd_7c1e', '--from', 'item-412', '--at', 'build/2'],
    server.url,
  );

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: `${JSON.stringify({
      error: {
        code: 'try_key_continues',
        message: "The run at build/2 continues build/1's session, which a copy can't carry.",
        next: 'boxxy try --draft d_7c1e --from item-412 --at build/1',
        family: 'refused',
      },
    })}\n`,
  });
});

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

  const stderr: unknown = JSON.parse(result.stderr);

  expect({ ...result, stderr }).toStrictEqual({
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

  const stderr: unknown = JSON.parse(result.stderr);

  expect({ ...result, stderr }).toStrictEqual({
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

test('it prints each event of item watch as one JSON line, and exits with success on Ctrl-C', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    item: {
      watch: implement(contract).item.watch.handler(async function* streamEvents(options) {
        yield {
          kind: 'waiting',
          item: 'memo-1',
          message: 'approve',
          report: { key: 'approval/1', name: 'approvalNeeded', value: { text: 'Ship it?' } },
        } as const;

        yield { kind: 'stopped', item: 'memo-1', message: 'approve' } as const;

        await new Promise((resolve) => {
          options.signal?.addEventListener('abort', resolve);
        });
      }),
    },
  });

  ctx.interruptAfterLines(2);

  const result = await ctx.run(['item', 'watch', '--awaiting'], server.url);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: [
      '{"kind":"waiting","item":"memo-1","message":"approve","report":{"key":"approval/1","name":"approvalNeeded","value":{"text":"Ship it?"}}}',
      '{"kind":"stopped","item":"memo-1","message":"approve"}',
      '',
    ].join('\n'),
    stderr: '',
  });
});

test('it prints each event of item watch as one readable line with --human', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    item: {
      watch: implement(contract).item.watch.handler(async function* streamEvents(options) {
        yield {
          kind: 'waiting',
          item: 'memo-1',
          message: 'approve',
          report: { key: 'approval/1', name: 'approvalNeeded', value: null },
        } as const;

        yield { kind: 'waiting', item: 'memo-2', message: 'approve', report: null } as const;
        yield { kind: 'stopped', item: 'memo-1', message: 'approve' } as const;

        await new Promise((resolve) => {
          options.signal?.addEventListener('abort', resolve);
        });
      }),
    },
  });

  ctx.interruptAfterLines(3);

  const result = await ctx.run(['item', 'watch', '--awaiting', '--human'], server.url);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: [
      'waiting  memo-1  approve  (report approval/1)',
      'waiting  memo-2  approve',
      'stopped  memo-1  approve',
      '',
    ].join('\n'),
    stderr: '',
  });
});

test.each([
  { name: 'neither flag', argv: ['item', 'watch'] },
  { name: 'both flags', argv: ['item', 'watch', '--awaiting', '--ended'] },
])('it refuses item watch with $name as a usage error that names both flags', async (row) => {
  const ctx = setupTest();

  const result = await ctx.run(row.argv, 'http://boxxy.test');

  const stderr: unknown = JSON.parse(result.stderr);

  expect({ ...result, stderr }).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: {
      error: {
        kind: 'usage',
        message:
          'Pass --awaiting to watch the items that wait on a message, or --ended to watch the items that end, and not both.',
      },
    },
  });
});

test('it refuses --since without --ended as a usage error', async () => {
  const ctx = setupTest();

  const result = await ctx.run(
    ['item', 'watch', '--awaiting', '--since', '5'],
    'http://boxxy.test',
  );

  expect(result.exitCode).toBe(2);
  expect(result.stderr).toContain('Pass --since with --ended only.');
});

test('it passes ended and since to item watch and prints each ending as one JSON line', async () => {
  const ctx = setupTest();
  const inputs: unknown[] = [];

  const server = startStandInServer({
    item: {
      watch: implement(contract).item.watch.handler(async function* streamEvents(options) {
        inputs.push(options.input);

        yield {
          kind: 'ended',
          item: 'memo-1',
          type: 'memo',
          reason: 'merged',
          sequence: 121,
        } as const;

        await new Promise((resolve) => {
          options.signal?.addEventListener('abort', resolve);
        });
      }),
    },
  });

  ctx.interruptAfterLines(1);

  const result = await ctx.run(['item', 'watch', '--ended', '--since', '120'], server.url);

  expect({ inputs, result }).toStrictEqual({
    inputs: [{ ended: true, since: 120 }],
    result: {
      exitCode: 0,
      stdout: '{"kind":"ended","item":"memo-1","type":"memo","reason":"merged","sequence":121}\n',
      stderr: '',
    },
  });
});

test('it prints an ending as one readable line with --human', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    item: {
      watch: implement(contract).item.watch.handler(async function* streamEvents(options) {
        yield {
          kind: 'ended',
          item: 'memo-1',
          type: 'memo',
          reason: 'merged',
          sequence: 121,
        } as const;

        await new Promise((resolve) => {
          options.signal?.addEventListener('abort', resolve);
        });
      }),
    },
  });

  ctx.interruptAfterLines(1);

  const result = await ctx.run(['item', 'watch', '--ended', '--human'], server.url);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: 'ended  memo-1  memo  merged  (sequence 121)\n',
    stderr: '',
  });
});

test('it passes result to item get, and shows the result it returns', async () => {
  const ctx = setupTest();
  const inputs: unknown[] = [];

  const server = startStandInServer({
    item: {
      get: implement(contract).item.get.handler((options) => {
        inputs.push(options.input);

        return {
          item: 'memo-1',
          type: 'memo',
          title: 'Stamp',
          body: null,
          fields: {},
          live: false,
          result: { reason: 'merged', value: { url: 'https://example.test/pull/1' } },
        };
      }),
    },
  });

  const result = await ctx.run(['item', 'get', 'memo-1', '--result'], server.url);

  const stdout: unknown = JSON.parse(result.stdout);

  expect({ inputs, exitCode: result.exitCode, stdout }).toStrictEqual({
    inputs: [{ item: 'memo-1', result: true }],
    exitCode: 0,
    stdout: {
      item: 'memo-1',
      type: 'memo',
      title: 'Stamp',
      body: null,
      fields: {},
      live: false,
      result: { reason: 'merged', value: { url: 'https://example.test/pull/1' } },
    },
  });
});

test('it prints a refused watch with its next command, and exits with the refused code', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    item: {
      watch: implement(contract).item.watch.handler(() => {
        throw new ORPCError('call_refused', { message: 'no caller' });
      }),
    },
  });

  const result = await ctx.run(['item', 'watch', '--awaiting'], server.url);

  const stderr: unknown = JSON.parse(result.stderr);

  expect({ ...result, stderr }).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: {
      error: {
        code: 'call_refused',
        message: 'no caller',
        next: 'boxxy --help',
        family: 'refused',
      },
    },
  });
});

test('it exits with the unavailable code when the server ends the watch', async () => {
  const ctx = setupTest();

  const server = startStandInServer({
    item: {
      watch: implement(contract).item.watch.handler(async function* streamEvents() {
        yield await Promise.resolve({
          kind: 'stopped',
          item: 'memo-1',
          message: 'approve',
        } as const);
      }),
    },
  });

  const result = await ctx.run(['item', 'watch', '--awaiting'], server.url);

  const stderr: unknown = JSON.parse(result.stderr);

  expect({ ...result, stderr }).toStrictEqual({
    exitCode: 3,
    stdout: '{"kind":"stopped","item":"memo-1","message":"approve"}\n',
    stderr: {
      error: {
        kind: 'unavailable',
        message: 'The server ended the watch, such as when it stops. Run the command again.',
      },
    },
  });
});

test('it lists watch in the help of the item commands', async () => {
  const ctx = setupTest();

  const result = await ctx.run(['item', '--help'], null);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: expect.stringMatching(/watch \[OPTIONS\]\s+With --awaiting, prints a line/u),
    stderr: '',
  });
});
