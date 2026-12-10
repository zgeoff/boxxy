import { expect, test } from 'bun:test';
import { basename, dirname, join } from 'node:path';
import { Glob } from 'bun';
import releaseConfig from './release-please-config.json' with { type: 'json' };

test('it gives each public package in apps, modules, adapters, libs, packages and plugins the release component @boxxy/<folder>', async () => {
  const manifests = await Array.fromAsync(
    new Glob('{apps,modules,adapters,libs,packages,plugins}/*/package.json').scan(import.meta.dir),
  );

  const manifestTexts = await Promise.all(
    manifests.map((manifest) => Bun.file(join(import.meta.dir, manifest)).text()),
  );

  const published = manifests.filter((_, index) => {
    const parsed: unknown = JSON.parse(manifestTexts[index] ?? '{}');

    return !(
      typeof parsed === 'object' &&
      parsed !== null &&
      'private' in parsed &&
      parsed.private === true
    );
  });

  const listed = published.map((manifest) => {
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
