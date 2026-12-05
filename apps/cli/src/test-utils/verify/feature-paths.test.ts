import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { collectFeatureScopes, isGlobMatch } from '@wringer/core';
import { collectUnmappedPaths } from './collect-unmapped-paths.ts';
import { featurePaths, getUnplacedPackages, ignoredPaths, smokeFeatures } from './feature-paths.ts';
import { verifyRegistry } from './verify-registry.ts';

async function setupTest() {
  const rootDir = join(import.meta.dir, '..', '..', '..', '..', '..');
  const scopes = collectFeatureScopes(verifyRegistry);

  const listed = await Bun.$`git ls-files -co --exclude-standard`.cwd(rootDir).text();

  return {
    rootDir,
    smokeNames: [...smokeFeatures],
    featureNames: verifyRegistry.features.map((feature) => feature.name),
    repoPaths: listed.split('\n').filter((path) => path !== ''),
    collectFlagged: (path: string) =>
      isGlobMatch(path, verifyRegistry.ignore)
        ? []
        : scopes.filter((scope) => isGlobMatch(path, scope.globs)).map((scope) => scope.name),
  };
}

test.each([
  { path: 'apps/server/src/handlers/report-handlers.ts', features: ['report-cost'] },
  { path: 'apps/cli/src/commands/report-commands.ts', features: ['report-cost'] },
  { path: 'packages/pepys/src/sink/to-wire-fact.ts', features: ['report-cost'] },
  { path: 'apps/server/src/handlers/plan-handlers.ts', features: ['plan-ordering'] },
  { path: 'apps/cli/src/commands/runner-commands.ts', features: ['runner-pause'] },
  { path: 'apps/server/src/handlers/notices-handlers.ts', features: ['hold-notice'] },
  { path: 'apps/cli/src/commands/signoff-commands.ts', features: ['owner-signoff'] },
  { path: 'apps/server/src/auth/check-access.ts', features: ['owner-mcp'] },
])('it flags the smoke features and $features for a change to $path', async (row) => {
  const ctx = await setupTest();

  const expected = [...new Set([...ctx.smokeNames, ...row.features])];

  expect(ctx.collectFlagged(row.path).toSorted()).toStrictEqual(expected.toSorted());
});

test.each([
  'apps/cli/src/hooks/run-session-start-hook.ts',
  'apps/cli/src/commands/attempt-commands.ts',
  'apps/server/src/handlers/attempt-handlers.ts',
])(
  'it flags the features that run a session, and the smoke features, for a change to %s',
  async (path) => {
    const ctx = await setupTest();

    expect(ctx.collectFlagged(path)).toStrictEqual([
      'file-item',
      'claim-settle',
      'report-cost',
      'plan-ordering',
      'hold-notice',
      'hold-recovery',
      'owner-signoff',
    ]);
  },
);

test.each([
  'apps/server/src/tick/run-tick.ts',
  'adapters/verifier-wringer/src/create-wringer-verifier.ts',
])('it flags the features that tick, and the smoke features, for a change to %s', async (path) => {
  const ctx = await setupTest();

  expect(ctx.collectFlagged(path)).toStrictEqual([
    'file-item',
    'claim-settle',
    'report-cost',
    'plan-ordering',
    'runner-pause',
    'hold-notice',
    'hold-recovery',
    'owner-signoff',
  ]);
});

test.each([
  'apps/cli/src/main.ts',
  'apps/cli/src/cli/run-cli.ts',
  'apps/cli/src/commands/item-commands.ts',
  'apps/cli/src/test-utils/verify/harness/main.ts',
  'apps/cli/src/test-utils/create-test-cli.ts',
  'apps/server/src/serve-api.ts',
  'apps/server/src/handlers/item-handlers.ts',
  'apps/server/src/handlers/runner-handlers.ts',
  'apps/server/src/test-utils/create-test-server.ts',
  'modules/planning/src/decide.ts',
  'modules/train/src/decide-merge.ts',
  'adapters/store-sqlite/src/index.ts',
  'libs/model/src/index.ts',
  'packages/pepys/src/create-pepys-reader.ts',
])('it flags only the smoke features for a change to the core file %s', async (path) => {
  const ctx = await setupTest();

  expect(ctx.collectFlagged(path)).toStrictEqual(ctx.smokeNames);
});

test.each([
  'apps/cli/src/test-utils/verify/verify-registry.ts',
  'apps/cli/src/test-utils/verify/feature-paths.ts',
  'apps/cli/src/test-utils/verify/verify.ts',
  'apps/cli/src/test-utils/verify/doctor/check-mcp-door.ts',
])(
  'it flags only the first smoke feature for a change to the verify tool file %s',
  async (path) => {
    const ctx = await setupTest();

    expect(ctx.collectFlagged(path)).toStrictEqual(['file-item']);
  },
);

test.each([
  'package.json',
  'apps/cli/package.json',
  'adapters/store-sqlite/package.json',
  'packages/pepys/package.json',
  'bun.lock',
  '.bun-version',
  '.release-please-manifest.json',
  'release-please-config.json',
])('it flags no feature for a change to %s', async (path) => {
  const ctx = await setupTest();

  expect(ctx.collectFlagged(path)).toStrictEqual([]);
  expect(collectUnmappedPaths([path], featurePaths, ignoredPaths)).toStrictEqual([]);
});

test('it leaves the files of a new package unmapped, its manifest too', () => {
  const paths = ['modules/new-thing/src/index.ts', 'modules/new-thing/package.json'];

  expect(collectUnmappedPaths(paths, featurePaths, ignoredPaths)).toStrictEqual(paths);
  expect(getUnplacedPackages(paths)).toStrictEqual(['modules/new-thing']);
});

test('it flags every workspace file that the verify CLI loads for a feature', async () => {
  const ctx = await setupTest();

  const built = await Bun.build({
    entrypoints: [join(ctx.rootDir, 'apps', 'cli', 'src', 'test-utils', 'verify', 'verify.ts')],
    target: 'bun',
    metafile: true,
  });

  const loaded = Object.keys(built.metafile?.inputs ?? {}).filter((path) =>
    /^(?<kind>apps|modules|adapters|libs|packages)\//u.test(path),
  );

  expect(loaded.filter((path) => ctx.collectFlagged(path).length === 0)).toStrictEqual([]);
});

test('it places every workspace package in the core paths, a feature or the ignore list', async () => {
  const ctx = await setupTest();

  expect(getUnplacedPackages(ctx.repoPaths)).toStrictEqual([]);
});

test.each([
  { glob: 'libs/mod*/**', placed: false },
  { glob: 'libs/**', placed: false },
  { glob: '**/package.json', placed: false },
  { glob: 'libs/{model,other}/**', placed: true },
  { glob: 'libs/model/**', placed: true },
  { glob: 'libs/{other}/**', placed: false },
  { glob: 'libs/model/other/**', placed: false },
  { glob: 'libs/{model,other}/other/**', placed: false },
])('it treats the glob $glob as placing a package: $placed', (row) => {
  const unplaced = getUnplacedPackages(['libs/model/src/index.ts'], [row.glob]);
  const expected = row.placed ? [] : ['libs/model'];

  expect(unplaced).toStrictEqual(expected);
});

test('it places a package only through a glob that matches one of its files', () => {
  const unplaced = getUnplacedPackages(
    ['libs/model/src/index.ts', 'libs/model/package.json'],
    ['libs/model/package.json', '**/package.json'],
  );

  expect(unplaced).toStrictEqual([]);
});

test('it leaves a package unplaced when only the any-package manifest glob matches its manifest', () => {
  const unplaced = getUnplacedPackages(
    ['libs/model/src/index.ts', 'libs/model/package.json'],
    ['**/package.json'],
  );

  expect(unplaced).toStrictEqual(['libs/model']);
});

test('it names no package for a file directly under a workspace folder', () => {
  expect(getUnplacedPackages(['packages/README.md', 'libs/notes.txt'], [])).toStrictEqual([]);
});

test.each([
  { path: 'apps/cli/src/test-utils/verify/signoff-journey.ts', feature: 'owner-signoff' },
  { path: 'apps/cli/src/test-utils/verify/checked-evidence-journey.ts', feature: 'claim-settle' },
])('it flags $feature and file-item for a change to the journey file $path', async (row) => {
  const ctx = await setupTest();

  expect(ctx.collectFlagged(row.path)).toContain(row.feature);
  expect(ctx.collectFlagged(row.path)).toContain('file-item');
});

test('it maps or ignores every path of the repo, so the gate fails on no unmapped path', async () => {
  const ctx = await setupTest();

  expect(collectUnmappedPaths(ctx.repoPaths, featurePaths, ignoredPaths)).toStrictEqual([]);
});

test('it ignores no source file that a journey runs', () => {
  const sources = [
    'apps/cli/src/main.ts',
    'apps/server/src/serve-api.ts',
    'modules/rules/example/prompts/build-v1.md',
    'modules/rules/example/rules.yaml',
    'modules/planning/src/decide.ts',
    'packages/pepys/src/create-pepys-reader.ts',
    'adapters/auth-oauth/src/http/create-public-door.ts',
    'adapters/verifier-wringer/src/create-wringer-verifier.ts',
  ];

  expect(collectUnmappedPaths(sources, {}, ignoredPaths)).toStrictEqual(sources);
});
