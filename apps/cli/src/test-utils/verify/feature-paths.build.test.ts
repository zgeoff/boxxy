import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { collectFeatureScopes, isGlobMatch } from '@wringer/core';
import { verifyRegistry } from './verify-registry.ts';

function setupTest() {
  const scopes = collectFeatureScopes(verifyRegistry);

  return {
    rootDir: join(import.meta.dir, '..', '..', '..', '..', '..'),
    featureNames: verifyRegistry.features.map((feature) => feature.name),
    collectFlagged: (path: string) =>
      isGlobMatch(path, verifyRegistry.ignore)
        ? []
        : scopes.filter((scope) => isGlobMatch(path, scope.globs)).map((scope) => scope.name),
  };
}

test('it flags every feature for a change to a workspace file that the verify CLI loads', async () => {
  const ctx = await setupTest();

  const built = await Bun.build({
    entrypoints: [join(ctx.rootDir, 'apps', 'cli', 'src', 'test-utils', 'verify', 'verify.ts')],
    target: 'bun',
    metafile: true,
  });

  const loaded = Object.keys(built.metafile?.inputs ?? {}).filter((path) =>
    /^(?<kind>apps|modules|adapters|libs|packages)\//u.test(path),
  );

  expect(
    loaded.filter((path) => ctx.collectFlagged(path).length < ctx.featureNames.length),
  ).toStrictEqual([]);
});
