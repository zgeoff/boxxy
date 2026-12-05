import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeTreeFiles } from '@zgeoff/testing/fs';
import { readGitEnv, runGit } from '@zgeoff/testing/git';
import { $ } from 'bun';
import { buildReportBody } from '../test-utils/build-report-body.ts';
import { findField } from './find-field.ts';
import { runCommand } from './run-command.ts';
import { runVerifyGate } from './run-verify-gate.ts';

async function setupTest() {
  const directory = await mkdtemp(join(import.meta.dir, '.test-run-verify-gate-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const repo = join(directory, 'repo');
  const runnerTemp = join(directory, 'runner-temp');
  const eventPath = join(directory, 'event.json');
  const scriptPath = join(import.meta.dir, 'run-verify-gate.ts');
  const verifyPath = join(import.meta.dir, '../../apps/cli/src/test-utils/verify/verify.ts');

  await mkdir(runnerTemp);

  const older = '0'.repeat(40);

  // the features that a change to `apps/cli/src/main.ts` maps to: the smoke features
  const featureNames = ['file-item', 'claim-settle'];
  const env = readGitEnv(directory);

  // The fixture's `verify` script runs boxxy's verify CLI, so the gate reads boxxy's real map of
  // paths to features against the fixture's history. `origin/main` names the base commit.
  await writeTreeFiles(repo, {
    'package.json': JSON.stringify({
      name: 'gate-fixture',
      scripts: { verify: `bun ${verifyPath}` },
    }),
    'README.md': '# Fixture\n',
    'bun.lock': '{ "lockfileVersion": 1 }\n',
    'apps/cli/src/main.ts': "console.log('boxxy');\n",
  });

  await runGit(repo, env, ['init', '--quiet']);
  await runGit(repo, env, ['add', '.']);
  await runGit(repo, env, ['commit', '--quiet', '--message', 'base']);
  await runGit(repo, env, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);

  const commitChange = async (files: Readonly<Record<string, string>>) => {
    await writeTreeFiles(repo, files);
    await runGit(repo, env, ['add', '.']);
    await runGit(repo, env, ['commit', '--quiet', '--message', 'change']);
  };

  // The gate prints the fingerprint of the whole change, even when it fails.
  const readFingerprint = async () => {
    const bodyFile = join(runnerTemp, 'probe-body.md');

    await writeFile(bodyFile, '');

    const result = await $`bun verify gate --base origin/main --body-file ${bodyFile}`
      .cwd(repo)
      .env(env)
      .nothrow()
      .quiet();

    const data = findField(JSON.parse(result.stdout.toString()), 'data');

    return String(findField(data, 'fingerprint'));
  };

  // Writes the event GitHub writes for a pull request into main, then runs the step's script.
  const runGate = async (
    body: string | null,
    pullRequest: Readonly<Record<string, unknown>> = {},
  ) => {
    await writeFile(
      eventPath,
      JSON.stringify({ pull_request: { body, base: { ref: 'main' }, ...pullRequest } }),
    );

    const result = await $`bun ${scriptPath}`
      .cwd(repo)
      .env({ ...env, GITHUB_EVENT_PATH: eventPath, RUNNER_TEMP: runnerTemp })
      .nothrow()
      .quiet();

    const annotations = result.stdout
      .toString()
      .split('\n')
      .filter((line) => line.startsWith('::error'));

    return { exitCode: result.exitCode, annotations };
  };

  return { commitChange, featureNames, older, readFingerprint, runGate };
}

test('it fails a change to a mapped path when the body holds no report', async () => {
  const ctx = await setupTest();

  await ctx.commitChange({ 'apps/cli/src/main.ts': "console.log('boxxy, changed');\n" });

  const gate = await ctx.runGate(null);

  expect(gate).toStrictEqual({
    exitCode: 1,
    annotations: ctx.featureNames.map(
      (name) => `::error title=verify gate::${name}: The PR body holds no wringer data comment.`,
    ),
  });
});

test('it passes a change to a mapped path from the renovate bot on a renovate branch with no report', async () => {
  const ctx = await setupTest();

  await ctx.commitChange({ 'apps/cli/src/main.ts': "console.log('boxxy, changed');\n" });

  const gate = await ctx.runGate(null, {
    head: { ref: 'renovate/left-pad-2.x' },
    user: { type: 'Bot', login: 'zgeoff-renovate[bot]' },
  });

  expect(gate).toStrictEqual({ exitCode: 0, annotations: [] });
});

test('it fails a change to a mapped path from a person on a renovate branch with no report', async () => {
  const ctx = await setupTest();

  await ctx.commitChange({ 'apps/cli/src/main.ts': "console.log('boxxy, changed');\n" });

  const gate = await ctx.runGate(null, {
    head: { ref: 'renovate/left-pad-2.x' },
    user: { type: 'User', login: 'tray-keeper' },
  });

  expect(gate).toStrictEqual({
    exitCode: 1,
    annotations: ctx.featureNames.map(
      (name) => `::error title=verify gate::${name}: The PR body holds no wringer data comment.`,
    ),
  });
});

test('it passes a change to a mapped path when the report holds a verdict of each feature at the fingerprint', async () => {
  const ctx = await setupTest();

  await ctx.commitChange({ 'apps/cli/src/main.ts': "console.log('boxxy, changed');\n" });

  const fingerprint = await ctx.readFingerprint();

  const body = buildReportBody({
    fingerprint,
    featureFingerprints: Object.fromEntries(ctx.featureNames.map((name) => [name, fingerprint])),
  });

  const gate = await ctx.runGate(body);

  expect(gate).toStrictEqual({ exitCode: 0, annotations: [] });
});

test('it passes a change to a mapped path when the report holds a stale verdict of each feature', async () => {
  const ctx = await setupTest();

  await ctx.commitChange({ 'apps/cli/src/main.ts': "console.log('boxxy, changed');\n" });

  const body = buildReportBody({
    fingerprint: ctx.older,
    featureFingerprints: Object.fromEntries(ctx.featureNames.map((name) => [name, ctx.older])),
  });

  const gate = await ctx.runGate(body);

  expect(gate).toStrictEqual({ exitCode: 0, annotations: [] });
});

test('it fails a change to a mapped path when the report holds no claim for some of its features', async () => {
  const ctx = await setupTest();

  await ctx.commitChange({ 'apps/cli/src/main.ts': "console.log('boxxy, changed');\n" });

  const body = buildReportBody({
    fingerprint: ctx.older,
    featureFingerprints: { 'file-item': ctx.older },
  });

  const gate = await ctx.runGate(body);

  expect(gate).toStrictEqual({
    exitCode: 1,
    annotations: ['::error title=verify gate::claim-settle: no claim in the data comment'],
  });
});

test('it fails a change to a path that no feature maps and no ignore glob matches', async () => {
  const ctx = await setupTest();

  await ctx.commitChange({ 'tools/new-thing/index.ts': 'export const thing = 1;\n' });

  const gate = await ctx.runGate(null);

  expect(gate).toStrictEqual({
    exitCode: 1,
    annotations: [
      '::error title=verify gate::tools/new-thing/index.ts: no feature maps this path, and no ignore glob matches it',
    ],
  });
});

test('it fails a new package that no list places by name', async () => {
  const ctx = await setupTest();

  await ctx.commitChange({ 'packages/fir/index.ts': 'export const fir = 1;\n' });

  const gate = await ctx.runGate(null);

  expect(gate.annotations).toContain(
    '::error title=verify gate::packages/fir: no list in feature-paths.ts names this package',
  );

  expect(gate.exitCode).toBe(1);
});

test('it fails a new package whose name is not ASCII', async () => {
  const ctx = await setupTest();

  await ctx.commitChange({ 'packages/é/index.ts': 'export const fir = 1;\n' });

  const gate = await ctx.runGate(null);

  expect(gate.annotations).toContain(
    '::error title=verify gate::packages/é: no list in feature-paths.ts names this package',
  );

  expect(gate.exitCode).toBe(1);
});

test('it fails when git cannot list the tracked files', async () => {
  const directory = await mkdtemp(join(import.meta.dir, '.test-run-verify-gate-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const eventPath = join(directory, 'event.json');

  await writeFile(
    eventPath,
    JSON.stringify({ pull_request: { body: null, base: { ref: 'main' } } }),
  );

  const errors: string[] = [];

  const exitCode = await runVerifyGate({
    cwd: directory,
    env: { GITHUB_EVENT_PATH: eventPath, RUNNER_TEMP: directory },
    runCommand: (argv) =>
      argv[0] === 'git'
        ? Promise.resolve({ exitCode: 128, stdout: '', stderr: 'fatal: not a git repository' })
        : Promise.resolve({ exitCode: 0, stdout: '', stderr: '' }),
    writeOutput: () => {},
    writeError: (text) => errors.push(text),
  });

  expect(exitCode).toBe(1);
  expect(errors.join('')).toContain('git ls-files failed');
});

test('it passes a change to a README directly under a workspace folder with no report', async () => {
  const ctx = await setupTest();

  await ctx.commitChange({ 'packages/README.md': '# Packages\n' });

  const gate = await ctx.runGate(null);

  expect(gate).toStrictEqual({ exitCode: 0, annotations: [] });
});

test('it passes a change to only a README with no report', async () => {
  const ctx = await setupTest();

  await ctx.commitChange({ 'README.md': '# Fixture\n\nA new paragraph.\n' });

  const gate = await ctx.runGate(null);

  expect(gate).toStrictEqual({ exitCode: 0, annotations: [] });
});

test('it passes a change to only the lock file with no report', async () => {
  const ctx = await setupTest();

  await ctx.commitChange({ 'bun.lock': '{ "lockfileVersion": 1, "workspaces": {} }\n' });

  const gate = await ctx.runGate(null);

  expect(gate).toStrictEqual({ exitCode: 0, annotations: [] });
});

test('it refuses a run whose environment names no event file', async () => {
  const output: string[] = [];
  const errors: string[] = [];

  const exitCode = await runVerifyGate({
    cwd: '/tmp/boxxy-test',
    env: { PATH: process.env['PATH'] },
    runCommand,
    writeOutput: (text) => {
      output.push(text);
    },
    writeError: (text) => {
      errors.push(text);
    },
  });

  expect({ exitCode, output, errors }).toStrictEqual({
    exitCode: 1,
    output: [],
    errors: ['::error::set GITHUB_EVENT_PATH and RUNNER_TEMP; a pull_request run sets both\n'],
  });
});
