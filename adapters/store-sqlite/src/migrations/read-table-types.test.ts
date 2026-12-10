import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { readTableTypes } from './read-table-types.ts';

test('it matches the committed table types, so `bun run generate` has run since the last migration', async () => {
  const committed = await readFile(new URL('../types.ts', import.meta.url), 'utf8');
  const tableTypes = await readTableTypes();

  expect(tableTypes).toBe(committed);
});
