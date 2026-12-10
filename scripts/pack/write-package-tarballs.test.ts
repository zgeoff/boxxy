import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { writeTreeFiles } from '@zgeoff/testing/fs';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';
import { writePackageTarballs } from './write-package-tarballs.ts';

async function setupTest() {
  const directory = await mkdtemp(join(import.meta.dir, '.test-write-package-tarballs-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const repo = join(directory, 'repo');
  const outDir = join(directory, 'tarballs');

  await mkdir(repo);

  const output: string[] = [];
  const errors: string[] = [];
  const packedTexts: string[] = [];
  const loggedCalls: string[][] = [];

  const runPack = (tarballsDir = outDir) =>
    writePackageTarballs({
      cwd: repo,
      env: { PATH: process.env['PATH'], HOME: directory },
      outDir: tarballsDir,
      fileSystem: nodeFileSystem,
      runCommand,
      runLoggedCommand: (argv, options) => {
        loggedCalls.push([...argv]);

        return runCommand(argv, options);
      },
      writeOutput: (text) => {
        output.push(text);
      },
      writeError: (text) => {
        errors.push(text);
      },
      writePacked: (packedText) => {
        packedTexts.push(packedText);

        return Promise.resolve();
      },
    });

  const readSHA256 = async (path: string) => {
    const bytes = await readFile(join(outDir, path));

    return new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
  };

  const readTarballFiles = async (path: string) => {
    const listing = await runCommand(['tar', '-tzf', join(outDir, path)], {
      cwd: directory,
      env: { PATH: process.env['PATH'] },
    });

    return listing.stdout.split('\n').filter(Boolean).toSorted();
  };

  return {
    repo,
    outDir,
    output,
    errors,
    packedTexts,
    loggedCalls,
    runPack,
    readSHA256,
    readTarballFiles,
  };
}

test('it packs a public package into a folder of its path and lists it with its SHA-256', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, {
    'libs/std/package.json': JSON.stringify({ name: '@acme/std', version: '0.4.0' }),
  });

  const exitCode = await ctx.runPack();
  const sha256 = await ctx.readSHA256('libs/std/acme-std-0.4.0.tgz');

  expect(exitCode).toBe(0);

  expect(ctx.packedTexts.map((text): unknown => JSON.parse(text))).toStrictEqual([
    [
      {
        folder: 'libs/std',
        name: '@acme/std',
        version: '0.4.0',
        file: 'libs/std/acme-std-0.4.0.tgz',
        sha256,
      },
    ],
  ]);
});

test('it packs every package in apps, modules, adapters, libs, packages and plugins, in path order', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, {
    'apps/kettle/package.json': JSON.stringify({ name: '@acme/kettle', version: '2.0.0' }),
    'modules/brew/package.json': JSON.stringify({ name: '@acme/brew', version: '0.3.0' }),
    'adapters/spout/package.json': JSON.stringify({ name: '@acme/spout', version: '0.1.0' }),
    'libs/std/package.json': JSON.stringify({ name: '@acme/std', version: '0.4.0' }),
    'packages/jar/package.json': JSON.stringify({ name: '@acme/jar', version: '1.0.0' }),
    'plugins/lid/package.json': JSON.stringify({ name: '@acme/lid', version: '0.2.0' }),
    'test-utils/package.json': JSON.stringify({ name: '@acme/test-utils', version: '0.0.0' }),
  });

  const exitCode = await ctx.runPack();

  expect(exitCode).toBe(0);

  expect(ctx.packedTexts.map((text): unknown => JSON.parse(text))).toStrictEqual([
    [
      expect.objectContaining({ file: 'adapters/spout/acme-spout-0.1.0.tgz' }),
      expect.objectContaining({ file: 'apps/kettle/acme-kettle-2.0.0.tgz' }),
      expect.objectContaining({ file: 'libs/std/acme-std-0.4.0.tgz' }),
      expect.objectContaining({ file: 'modules/brew/acme-brew-0.3.0.tgz' }),
      expect.objectContaining({ file: 'packages/jar/acme-jar-1.0.0.tgz' }),
      expect.objectContaining({ file: 'plugins/lid/acme-lid-0.2.0.tgz' }),
    ],
  ]);
});

test('it skips a private package and packs the rest', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, {
    'libs/kettle/package.json': JSON.stringify({ name: '@acme/kettle', private: true }),
    'libs/std/package.json': JSON.stringify({ name: '@acme/std', version: '0.4.0' }),
  });

  const exitCode = await ctx.runPack();

  expect(exitCode).toBe(0);
  expect(ctx.output).toContain('skipping @acme/kettle: private\n');

  expect(ctx.packedTexts.map((text): unknown => JSON.parse(text))).toStrictEqual([
    [expect.objectContaining({ name: '@acme/std' })],
  ]);
});

test('it builds a package that defines a build script, and packs what the build wrote', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, {
    'libs/std/package.json': JSON.stringify({
      name: '@acme/std',
      version: '0.4.0',
      files: ['dist'],
      scripts: { build: 'mkdir -p dist && echo built > dist/index.js' },
    }),
  });

  const exitCode = await ctx.runPack();
  const files = await ctx.readTarballFiles('libs/std/acme-std-0.4.0.tgz');

  expect(exitCode).toBe(0);
  expect(files).toStrictEqual(['package/dist/index.js', 'package/package.json']);
});

test('it runs the build and the pack through the runner that streams their output to the log', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, {
    'libs/std/package.json': JSON.stringify({
      name: '@acme/std',
      version: '0.4.0',
      scripts: { build: 'echo built' },
    }),
  });

  const exitCode = await ctx.runPack();

  expect(exitCode).toBe(0);

  expect(ctx.loggedCalls).toStrictEqual([
    ['bun', 'run', 'build'],
    ['bun', 'pm', 'pack', '--destination', join(ctx.outDir, 'libs/std')],
  ]);
});

test('it refuses to run when no tarball folder is given', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, {
    'libs/std/package.json': JSON.stringify({ name: '@acme/std', version: '0.4.0' }),
  });

  const exitCode = await ctx.runPack('');

  expect({ exitCode, errors: ctx.errors, loggedCalls: ctx.loggedCalls }).toStrictEqual({
    exitCode: 1,
    errors: ['::error::TARBALLS names no folder for the tarballs\n'],
    loggedCalls: [],
  });
});

test('it refuses a package.json that holds no JSON object and packs nothing', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, {
    'libs/kettle/package.json': 'null',
    'libs/std/package.json': JSON.stringify({ name: '@acme/std', version: '0.4.0' }),
  });

  const exitCode = await ctx.runPack();

  expect({ exitCode, errors: ctx.errors, loggedCalls: ctx.loggedCalls }).toStrictEqual({
    exitCode: 1,
    errors: [`::error::${join(ctx.repo, 'libs/kettle')}/package.json holds no JSON object\n`],
    loggedCalls: [],
  });
});

test('it refuses a public package.json with no version and packs nothing', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, {
    'libs/std/package.json': JSON.stringify({ name: '@acme/std' }),
  });

  const exitCode = await ctx.runPack();

  expect({ exitCode, errors: ctx.errors, packedTexts: ctx.packedTexts }).toStrictEqual({
    exitCode: 1,
    errors: [`::error::${join(ctx.repo, 'libs/std')}/package.json names no package and version\n`],
    packedTexts: [],
  });
});

test('it refuses when the tarball folder of a package holds another tarball already', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, {
    'libs/std/package.json': JSON.stringify({ name: '@acme/std', version: '0.4.0' }),
  });

  await writeTreeFiles(ctx.outDir, { 'libs/std/acme-std-0.3.9.tgz': 'an older pack' });

  const exitCode = await ctx.runPack();

  expect({ exitCode, errors: ctx.errors, packedTexts: ctx.packedTexts }).toStrictEqual({
    exitCode: 1,
    errors: [`::error::bun pm pack left 2 tarballs in ${join(ctx.outDir, 'libs/std')}\n`],
    packedTexts: [],
  });
});

test('it refuses a package whose export names a file the tarball leaves out', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, {
    'libs/std/package.json': JSON.stringify({
      name: '@acme/std',
      version: '0.4.0',
      files: ['src', '!src/test-utils'],
      exports: { '.': './src/index.ts', './test-utils/*': './src/test-utils/*.ts' },
    }),
    'libs/std/src/index.ts': 'export const std = 1;\n',
    'libs/std/src/test-utils/build-mock-std.ts': 'export const buildMockStd = 1;\n',
  });

  const exitCode = await ctx.runPack();

  expect({ exitCode, errors: ctx.errors, packedTexts: ctx.packedTexts }).toStrictEqual({
    exitCode: 1,
    errors: [
      '::error::@acme/std: the export "./test-utils/*" names ./src/test-utils/*.ts, which the tarball does not hold\n',
    ],
    packedTexts: [],
  });
});

test('it refuses a package whose shipped source imports a name its manifest does not list', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.repo, {
    'libs/std/package.json': JSON.stringify({
      name: '@acme/std',
      version: '0.4.0',
      files: ['src'],
      devDependencies: { kettle: '1.0.0' },
    }),
    'libs/std/src/index.ts': "import { boil } from 'kettle';\n\nexport const std = boil;\n",
  });

  const exitCode = await ctx.runPack();

  expect({ exitCode, errors: ctx.errors, packedTexts: ctx.packedTexts }).toStrictEqual({
    exitCode: 1,
    errors: [
      '::error::@acme/std: src/index.ts imports kettle, which the manifest lists in no dependency field\n',
    ],
    packedTexts: [],
  });
});
