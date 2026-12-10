import { expect, test } from 'bun:test';
import { buildBoxxyCLISnapshot } from '../../apps/cli/src/commands/build-boxxy-cli-snapshot.ts';
import { cliSnapshotURL } from './write-cli-snapshot.ts';

// Compared as parsed JSON, because the formatter rewrites the committed file's layout.
test('it matches the committed cli.json to the contract and the CLI config', async () => {
  const text = await Bun.file(cliSnapshotURL).text();

  const committed: unknown = JSON.parse(text);
  const built: unknown = JSON.parse(buildBoxxyCLISnapshot());

  expect(committed, 'run `bun run render:cli`').toStrictEqual(built);
});
