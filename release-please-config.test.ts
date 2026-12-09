import { expect, test } from 'bun:test';
import { basename, dirname } from 'node:path';
import { Glob } from 'bun';
import releaseConfig from './release-please-config.json' with { type: 'json' };

test('it gives each package in apps, modules, adapters, libs and packages the release component @boxxy/<folder>', async () => {
  const manifests = await Array.fromAsync(
    new Glob('{apps,modules,adapters,libs,packages}/*/package.json').scan(import.meta.dir),
  );

  const listed = manifests.map((manifest) => {
    const path = dirname(manifest);

    return [path, `@boxxy/${basename(path)}`] as const;
  });

  const components = Object.entries(releaseConfig.packages).map(
    ([path, entry]) => [path, entry.component] as const,
  );

  expect(Object.fromEntries(components)).toStrictEqual(Object.fromEntries(listed));
});

test('it links every package into one version group after the workspace plugin, which skips its own merge', () => {
  const components = Object.values(releaseConfig.packages).map((entry) => entry.component);

  expect(releaseConfig.plugins).toStrictEqual([
    { type: 'node-workspace', merge: false },
    { type: 'linked-versions', groupName: 'boxxy', components: components.toSorted() },
  ]);
});
