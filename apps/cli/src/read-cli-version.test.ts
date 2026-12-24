import { expect, test } from 'bun:test';
import { readCLIVersion } from './read-cli-version.ts';

test('it reads the version from the CLI package manifest', async () => {
  const manifest = await import('../package.json');
  const version = await readCLIVersion();

  expect(version).toBe(manifest.version);
});
