import { expect, test } from 'bun:test';
import { pickCLIVersion, readCLIVersion } from './read-cli-version.ts';

test('#readCLIVersion reads the version from the CLI package manifest', async () => {
  const manifest = await import('../package.json');
  const version = await readCLIVersion();

  expect(version).toBe(manifest.version);
});

test.each([
  { manifest: { version: '1.2.3' }, version: '1.2.3' },
  { manifest: { name: '@boxxy/cli' }, version: '0.0.0' },
  { manifest: { version: '' }, version: '0.0.0' },
  { manifest: { version: 7 }, version: '0.0.0' },
  { manifest: null, version: '0.0.0' },
  { manifest: ['1.2.3'], version: '0.0.0' },
])('#pickCLIVersion answers $version for the manifest $manifest', (row) => {
  expect(pickCLIVersion(row.manifest)).toBe(row.version);
});
