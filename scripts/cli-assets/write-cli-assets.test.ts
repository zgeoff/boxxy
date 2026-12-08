import { expect, onTestFinished, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeTreeFiles } from '@zgeoff/testing/fs';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';
import { writeCLIAssets } from './write-cli-assets.ts';

interface StubBinaryAnswers {
  readonly version: string;
}

async function setupTest() {
  const directory = await mkdtemp(join(import.meta.dir, '.test-write-cli-assets-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const bin = join(directory, 'bin');
  const repo = join(directory, 'repo');
  const outDir = join(directory, 'out');
  const bunLog = join(directory, 'bun.log');

  await mkdir(bin);
  await mkdir(repo);
  await mkdir(outDir);
  await writeFile(bunLog, '');

  // bun stands in for the compile: it logs each call and writes a script that answers the checks
  // as the binary would, with the version the test gives.
  const createBun = async (answers: StubBinaryAnswers) => {
    await writeFile(
      join(bin, 'bun'),
      [
        '#!/usr/bin/env bash',
        `echo "bun $* url=\${BOXXY_URL:-none}" >> '${bunLog}'`,
        'while [ "$#" -gt 0 ]; do [ "$1" = --outfile ] && out="$2"; shift; done',
        'cat > "$out" <<EOF',
        '#!/usr/bin/env bash',
        String.raw`case "\$1" in`,
        `  --version) echo ${answers.version} ;;`,
        "  --help) echo 'usage: boxxy <command> [flags]' ;;",
        "  hook) echo 'error: BOXXY_URL is not set' >&2; exit 2 ;;",
        'esac',
        'EOF',
        'chmod +x "$out"',
        '',
      ].join('\n'),
    );

    await chmod(join(bin, 'bun'), 0o755);
  };

  const writeCLIPackage = (version: string) =>
    writeTreeFiles(repo, {
      'apps/cli/package.json': JSON.stringify({ name: '@boxxy/cli', version }),
      'apps/cli/hook-plugin/.claude-plugin/plugin.json': '{"name":"boxxy"}\n',
      'apps/cli/hook-plugin/hooks/hooks.json': '{"hooks":{}}\n',
    });

  const output: string[] = [];
  const errors: string[] = [];
  const sumsSHA256s: string[] = [];

  const runBuild = (assetsDir = outDir) =>
    writeCLIAssets({
      cwd: repo,
      env: { PATH: `${bin}:${process.env['PATH']}`, HOME: directory, BOXXY_URL: 'http://boxxy' },
      outDir: assetsDir,
      fileSystem: nodeFileSystem,
      runCommand,
      writeOutput: (text) => {
        output.push(text);
      },
      writeError: (text) => {
        errors.push(text);
      },
      writeSumsSHA256: (sha256) => {
        sumsSHA256s.push(sha256);

        return Promise.resolve();
      },
    });

  const readBunCalls = async () => {
    const log = await readFile(bunLog, 'utf8');

    return log.split('\n').filter(Boolean);
  };

  return {
    repo,
    outDir,
    output,
    errors,
    sumsSHA256s,
    createBun,
    writeCLIPackage,
    runBuild,
    readBunCalls,
  };
}

test('it leaves the binary, the plug-in archive and SHA256SUMS, and nothing else, in the folder', async () => {
  const ctx = await setupTest();

  await ctx.createBun({ version: '0.2.0' });
  await ctx.writeCLIPackage('0.2.0');

  const exitCode = await ctx.runBuild();
  const files = await readdir(ctx.outDir);

  expect(exitCode).toBe(0);

  expect(files.toSorted()).toStrictEqual([
    'SHA256SUMS',
    'boxxy-hook-plugin.tar.gz',
    'boxxy-linux-x64',
  ]);
});

test('it writes a SHA256SUMS that sha256sum checks in the asset folder', async () => {
  const ctx = await setupTest();

  await ctx.createBun({ version: '0.2.0' });
  await ctx.writeCLIPackage('0.2.0');
  await ctx.runBuild();

  const check = await runCommand(['sha256sum', '-c', 'SHA256SUMS'], {
    cwd: ctx.outDir,
    env: { PATH: process.env['PATH'] },
  });

  expect({ exitCode: check.exitCode, stdout: check.stdout }).toStrictEqual({
    exitCode: 0,
    stdout: 'boxxy-linux-x64: OK\nboxxy-hook-plugin.tar.gz: OK\n',
  });
});

test('it hands on the SHA-256 of SHA256SUMS', async () => {
  const ctx = await setupTest();

  await ctx.createBun({ version: '0.2.0' });
  await ctx.writeCLIPackage('0.2.0');
  await ctx.runBuild();

  const sums = await readFile(join(ctx.outDir, 'SHA256SUMS'));

  expect(ctx.sumsSHA256s).toStrictEqual([
    new Bun.CryptoHasher('sha256').update(sums).digest('hex'),
  ]);
});

test('it compiles the CLI entry for linux x64 and gives the compile no BOXXY_URL', async () => {
  const ctx = await setupTest();

  await ctx.createBun({ version: '0.2.0' });
  await ctx.writeCLIPackage('0.2.0');
  await ctx.runBuild();

  const bunCalls = await ctx.readBunCalls();

  expect(bunCalls).toStrictEqual([
    `bun build --compile --target=bun-linux-x64 src/main.ts --outfile ${join(ctx.outDir, 'boxxy-linux-x64')} url=none`,
  ]);
});

test('it fails and hands on no SHA-256 when the binary prints another version', async () => {
  const ctx = await setupTest();

  await ctx.createBun({ version: '0.1.0' });
  await ctx.writeCLIPackage('0.2.0');

  const exitCode = await ctx.runBuild();

  expect({ exitCode, errors: ctx.errors, sumsSHA256s: ctx.sumsSHA256s }).toStrictEqual({
    exitCode: 1,
    errors: ['::error::boxxy-linux-x64 --version printed "0.1.0\\n", not "0.2.0\\n"\n'],
    sumsSHA256s: [],
  });
});

test('it refuses a CLI package.json with no version and builds nothing', async () => {
  const ctx = await setupTest();

  await ctx.createBun({ version: '0.2.0' });

  await writeTreeFiles(ctx.repo, {
    'apps/cli/package.json': JSON.stringify({ name: '@boxxy/cli' }),
  });

  const exitCode = await ctx.runBuild();
  const bunCalls = await ctx.readBunCalls();

  expect({ exitCode, errors: ctx.errors, bunCalls }).toStrictEqual({
    exitCode: 1,
    errors: ['::error::apps/cli/package.json names no public package and version\n'],
    bunCalls: [],
  });
});

test('it refuses to run when no asset folder is given', async () => {
  const ctx = await setupTest();

  await ctx.createBun({ version: '0.2.0' });
  await ctx.writeCLIPackage('0.2.0');

  const exitCode = await ctx.runBuild('');
  const bunCalls = await ctx.readBunCalls();

  expect({ exitCode, errors: ctx.errors, bunCalls }).toStrictEqual({
    exitCode: 1,
    errors: ['::error::CLI_ASSETS names no folder for the assets\n'],
    bunCalls: [],
  });
});

test('it compiles the real CLI into a binary that passes every check', async () => {
  const ctx = await setupTest();

  const exitCode = await writeCLIAssets({
    cwd: join(import.meta.dir, '../..'),
    env: { PATH: process.env['PATH'], HOME: process.env['HOME'] },
    outDir: ctx.outDir,
    fileSystem: nodeFileSystem,
    runCommand,
    writeOutput: () => {},
    writeError: (text) => {
      ctx.errors.push(text);
    },
    writeSumsSHA256: () => Promise.resolve(),
  });

  expect({ exitCode, errors: ctx.errors }).toStrictEqual({ exitCode: 0, errors: [] });
});
