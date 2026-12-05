import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';
import { releaseCLIAssets } from './release-cli-assets.ts';

async function setupTest() {
  const directory = await mkdtemp(join(import.meta.dir, '.test-release-cli-assets-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const outDir = join(directory, 'out');

  await mkdir(outDir);

  const errors: string[] = [];

  return { outDir, errors };
}

test('it compiles the real CLI into a binary that passes every check in a rehearsal', async () => {
  const ctx = await setupTest();

  const exitCode = await releaseCLIAssets({
    modeText: 'rehearse',
    cwd: join(import.meta.dir, '../..'),
    env: { PATH: process.env['PATH'], HOME: process.env['HOME'] },
    pathsText: '',
    releasedVersionsText: '',
    repository: 'zgeoff/boxxy',
    outDir: ctx.outDir,
    fileSystem: nodeFileSystem,
    runCommand,
    writeOutput: () => {},
    writeError: (text) => {
      ctx.errors.push(text);
    },
  });

  expect({ exitCode, errors: ctx.errors }).toStrictEqual({ exitCode: 0, errors: [] });
});
