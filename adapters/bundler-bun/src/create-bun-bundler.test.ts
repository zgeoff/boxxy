import { expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildSourceFiles } from '@boxxy/versions/test-utils/build-source-files';
import { createInProcessHost } from '@boxxy/versions/test-utils/create-in-process-host';
import { createTempDir } from '@zgeoff/testing/fs';
import invariant from 'tiny-invariant';
import { createBunBundler } from './create-bun-bundler.ts';

function setupTest() {
  const folder = createTempDir('bundler-bun');
  const pluginEntry = path.join(folder.path, 'writing-plugin.ts');

  writeFileSync(
    path.join(folder.path, 'draft-step.ts'),
    [
      "import { z } from 'zod';",
      "import { defineStep } from '@boxxy/kit';",
      "export const draft = defineStep({ name: 'draft', input: z.object({ brief: z.string() }), outcomes: { drafted: z.object({ text: z.string() }) } });",
    ].join('\n'),
  );

  writeFileSync(
    pluginEntry,
    [
      "import { z } from 'zod';",
      "import { definePlugin, defineWorker } from '@boxxy/kit';",
      "import { draft } from './draft-step.ts';",
      'export { draft };',
      "export const writer = defineWorker({ name: 'writer', settings: z.object({}) });",
      "export const writing = definePlugin({ name: 'writing', steps: [draft], workers: [writer] });",
    ].join('\n'),
  );

  const brokenEntry = path.join(folder.path, 'broken-plugin.ts');

  writeFileSync(brokenEntry, 'export default {');

  const bundler = createBunBundler({
    plugins: new Map([
      ['@example/writing', pluginEntry],
      ['@example/broken', brokenEntry],
      ['@example/missing', path.join(folder.path, 'missing-plugin.ts')],
    ]),
  });

  const host = createInProcessHost();

  const checkBundle = (bundle: Uint8Array) =>
    host
      .start({
        bundle,
        installed: { workers: ['writer'], functions: [], processes: [], reporters: [], events: [] },
      })
      .request({ kind: 'check', live: null });

  return { bundler, checkBundle };
}

test('it bundles the deployment, its own files and its plug-ins into one module the evaluator checks', async () => {
  const ctx = setupTest();

  const bundled = await ctx.bundler.bundle(
    buildSourceFiles({
      'deployment.ts': [
        "import { defineDeployment, definePool } from '@boxxy/kit';",
        "import { writing } from '@example/writing';",
        "import { recipes } from './recipes/index.ts';",
        "export default defineDeployment({ plugins: [writing], recipes, limits: [], pools: [definePool({ name: 'all', takes: {}, order: () => [] })] });",
      ].join('\n'),
      'recipes/index.ts': [
        "import { defineRecipe } from '@boxxy/kit';",
        "import { draft, writer } from '@example/writing';",
        "export const recipes = [defineRecipe(draft, { name: 'draft-v1', worker: writer, settings: {}, attempts: 1, timeoutMinutes: null })];",
      ].join('\n'),
    }),
  );

  invariant(bundled.ok, 'the bundler refused the files');

  const checked = await ctx.checkBundle(bundled.value);

  expect(checked).toMatchObject({
    kind: 'checked',
    manifest: { recipes: [{ name: 'draft-v1', step: 'draft', worker: 'writer' }] },
  });
});

test('it gives the same bytes for the same files, with no path of its build folder in them', async () => {
  const ctx = setupTest();

  const files = buildSourceFiles({
    'deployment.ts': "import { helper } from './helper.ts';\nexport default helper;",
    'helper.ts': 'export const helper = { plugins: [], limits: [], pools: [] };',
  });

  const first = await ctx.bundler.bundle(files);
  const second = await ctx.bundler.bundle(files);

  invariant(first.ok && second.ok, 'the bundler refused the files');

  const text = new TextDecoder().decode(first.value);

  expect({
    same: Buffer.compare(first.value, second.value) === 0,
    holdsFolder: text.includes('boxxy-deployment') || text.includes('helper.ts'),
  }).toStrictEqual({ same: true, holdsFolder: false });
});

test.each(['node:fs', 'bun', 'ts-pattern', 'zod/v4', '@boxxy/kit/server'])(
  'it refuses an import of %s',
  async (module) => {
    const ctx = setupTest();

    const bundled = await ctx.bundler.bundle(
      buildSourceFiles({
        'deployment.ts': `import * as imported from '${module}';\nexport default { imported };`,
      }),
    );

    expect(bundled).toStrictEqual({
      ok: false,
      failure: [`deployment.ts imports ${module}, which is not the kit, zod or a plug-in`],
    });
  },
);

test.each(['../../etc/hostname', '/etc/hostname', './missing.ts'])(
  'it refuses an import of %s, a file the deployment does not hold',
  async (file) => {
    const ctx = setupTest();

    const bundled = await ctx.bundler.bundle(
      buildSourceFiles({
        'deployment.ts': `import secret from '${file}';\nexport default { secret };`,
      }),
    );

    expect(bundled).toStrictEqual({
      ok: false,
      failure: [`deployment.ts imports ${file}, which is outside the deployment's files`],
    });
  },
);

test.each([
  { specifier: './policy.ts', file: 'policy.ts' },
  { specifier: './policy', file: 'policy.ts' },
  { specifier: './policy', file: 'policy/index.ts' },
])(
  'it bundles an import of $specifier from $file into a module the evaluator checks',
  async (row) => {
    const ctx = setupTest();

    const bundled = await ctx.bundler.bundle(
      buildSourceFiles({
        'deployment.ts': `import { policy } from '${row.specifier}';\nexport default policy;`,
        [row.file]: 'export const policy = { plugins: [], limits: [], pools: [] };',
      }),
    );

    invariant(bundled.ok, 'the bundler refused the files');

    const checked = await ctx.checkBundle(bundled.value);

    expect(checked).toMatchObject({ kind: 'checked' });
  },
);

test('it bundles a deployment.ts that starts with a hashbang into a module the evaluator checks', async () => {
  const ctx = setupTest();

  const bundled = await ctx.bundler.bundle(
    buildSourceFiles({
      'deployment.ts': '#!/usr/bin/env bun\nexport default { plugins: [], limits: [], pools: [] };',
    }),
  );

  invariant(bundled.ok, 'the bundler refused the files');

  const checked = await ctx.checkBundle(bundled.value);

  expect(checked).toMatchObject({ kind: 'checked' });
});

test.each(['zod', '@boxxy/kit'])('it refuses a dynamic import of %s', async (module) => {
  const ctx = setupTest();

  const bundled = await ctx.bundler.bundle(
    buildSourceFiles({
      'deployment.ts': `export default { plugins: [], limits: [], pools: [], load: () => import('${module}') };`,
    }),
  );

  expect(bundled).toStrictEqual({
    ok: false,
    failure: [`deployment.ts imports ${module} dynamically, which the evaluator can't load`],
  });
});

test('it refuses a submitted file whose name leads outside the deployment', async () => {
  const ctx = setupTest();

  const bundled = await ctx.bundler.bundle(
    buildSourceFiles({ 'deployment.ts': 'export default {};', '../plugin.ts': 'export {};' }),
  );

  expect(bundled).toStrictEqual({
    ok: false,
    failure: ['the file ../plugin.ts is outside the deployment'],
  });
});

test('it refuses a build-time macro', async () => {
  const ctx = setupTest();

  const bundled = await ctx.bundler.bundle(
    buildSourceFiles({
      'deployment.ts':
        "import { pickName } from './names.ts' with { type: 'macro' };\nexport default { name: pickName() };",
      'names.ts': "export const pickName = () => 'essay';",
    }),
  );

  expect(bundled).toStrictEqual({ ok: false, failure: ['deployment.ts:2: Macros are disabled'] });
});

test('it returns the build errors of source that does not parse', async () => {
  const ctx = setupTest();

  const bundled = await ctx.bundler.bundle(
    buildSourceFiles({ 'deployment.ts': 'export default {' }),
  );

  expect(bundled).toStrictEqual({
    ok: false,
    failure: [expect.stringMatching(/^deployment\.ts:1: /u)],
  });
});

test.each(['@example/broken', '@example/missing'])(
  'it keeps the path of the plug-in %s on the server out of its build errors',
  async (plugin) => {
    const ctx = setupTest();

    const bundled = await ctx.bundler.bundle(
      buildSourceFiles({
        'deployment.ts': `import imported from '${plugin}';\nexport default imported;`,
      }),
    );

    expect(bundled).toStrictEqual({
      ok: false,
      failure: [expect.not.stringContaining('-plugin.ts')],
    });
  },
);

test('it refuses source with no deployment.ts', async () => {
  const ctx = setupTest();

  const bundled = await ctx.bundler.bundle(buildSourceFiles({ 'index.ts': 'export default {};' }));

  expect(bundled).toStrictEqual({
    ok: false,
    failure: ["the deployment's files have no deployment.ts"],
  });
});
