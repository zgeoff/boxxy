import { expect, test } from 'bun:test';
import { readTranscriptRows } from './read-transcript-rows.ts';

test('it reads every row of a transcript that atc holds', async () => {
  const pages = [
    [{ role: 'user' as const, text: 'One.', tools: [], at: 1 }],
    [{ role: 'assistant' as const, text: 'Two.', tools: [], at: 2 }],
  ];

  const rows = await readTranscriptRows({ kind: 'read', rows: pages.flat() });

  expect(rows).toStrictEqual(pages.flat());
});

test('it answers null for a read with no rows to read', async () => {
  const rows = await readTranscriptRows({ kind: 'absent' });

  expect(rows).toBeNull();
});
