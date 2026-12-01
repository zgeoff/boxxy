import { expect, test } from 'bun:test';
import { brandSchemas } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { createFakeTranscriptArchive } from './create-fake-transcript-archive.ts';

function setupTest() {
  return { archive: createFakeTranscriptArchive() };
}

test('#write keeps the file under the session name and answers its rows', async () => {
  const ctx = setupTest();

  const header = {
    atcSession: brandSchemas.atcSessionId.parse('atc-1'),
    record: null,
    exitDetail: null,
  };

  const rows = [{ role: 'user' as const, text: 'Build the widget.', tools: [], at: 1000 }];

  const saved = await ctx.archive.write({ header, rows });

  expect([saved, ctx.archive.files.get('atc-1.jsonl.gz')]).toStrictEqual([
    { path: 'atc-1.jsonl.gz', bytes: expect.any(Number), rows: 1 },
    { header, rows },
  ]);
});

test('#read answers the header and every row of the file', async () => {
  const ctx = setupTest();

  const header = {
    atcSession: brandSchemas.atcSessionId.parse('atc-1'),
    record: null,
    exitDetail: null,
  };

  const rows = [
    { role: 'user' as const, text: 'One.', tools: [], at: 1 },
    { role: 'user' as const, text: 'Two.', tools: [], at: 2 },
  ];

  await ctx.archive.write({ header, rows });

  const file = await ctx.archive.read('atc-1.jsonl.gz');

  invariant(file !== null, 'the archive holds the file');

  expect([file.header, await Array.fromAsync(file.rows)]).toStrictEqual([header, rows]);
});

test('#read answers null for a path with no file', async () => {
  const ctx = setupTest();

  const file = await ctx.archive.read('atc-1.jsonl.gz');

  expect(file).toBeNull();
});

test('#write throws the error set for the next write, once', async () => {
  const ctx = setupTest();

  const header = {
    atcSession: brandSchemas.atcSessionId.parse('atc-1'),
    record: null,
    exitDetail: null,
  };

  ctx.archive.failNextWrite(new Error('disk full'));

  const first = await ctx.archive.write({ header, rows: [] }).then(
    () => 'written',
    (error: unknown) => (error instanceof Error ? error.message : 'unknown'),
  );

  const second = await ctx.archive.write({ header, rows: [] });

  expect([first, second.path]).toStrictEqual(['disk full', 'atc-1.jsonl.gz']);
});
