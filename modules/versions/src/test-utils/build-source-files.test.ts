import { expect, test } from 'bun:test';
import { buildSourceFiles } from './build-source-files.ts';

test('it encodes each file as UTF-8 under its path', () => {
  expect(buildSourceFiles({ 'prompts/draft.md': 'Café.' })).toStrictEqual(
    new Map([['prompts/draft.md', new Uint8Array([67, 97, 102, 195, 169, 46])]]),
  );
});
