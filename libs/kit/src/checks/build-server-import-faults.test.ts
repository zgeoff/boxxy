import { expect, test } from 'bun:test';
import { buildServerImportFaults } from './build-server-import-faults.ts';

test('it faults each server module a bundle imports as imports-server-package', () => {
  expect(buildServerImportFaults(['@acme/writing/server', '@acme/git-adapter'])).toStrictEqual([
    { kind: 'imports-server-package', module: '@acme/writing/server' },
    { kind: 'imports-server-package', module: '@acme/git-adapter' },
  ]);
});

test('it finds no fault in a bundle that imports no server module', () => {
  expect(buildServerImportFaults([])).toStrictEqual([]);
});
