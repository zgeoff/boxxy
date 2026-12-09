import { expect, test } from 'bun:test';
import { buildContractSnapshot } from '../../libs/contract/src/build-contract-snapshot.ts';
import { contractSnapshotURL } from './write-contract-snapshot.ts';

// Compared as parsed JSON, because the formatter rewrites the committed file's layout.
test('it matches the committed contract.json to the contract', async () => {
  const text = await Bun.file(contractSnapshotURL).text();

  const committed: unknown = JSON.parse(text);
  const built: unknown = JSON.parse(buildContractSnapshot());

  expect(committed, 'run `bun run render:contract`').toStrictEqual(built);
});

test('it builds the same snapshot on every call', () => {
  expect(buildContractSnapshot()).toBe(buildContractSnapshot());
});
