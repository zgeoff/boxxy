import { expect, onTestFinished, test } from 'bun:test';
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { buildMockRowStream } from '@boxxy/dispatch/test-utils/build-mock-row-stream';
import { brandSchemas } from '@boxxy/model';
import type { TranscriptRow } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { createTranscriptArchive } from './create-transcript-archive.ts';

async function setupTest() {
  const folder = await mkdtemp(join(tmpdir(), 'boxxy-test-transcripts-'));

  onTestFinished(() => rm(folder, { recursive: true, force: true }));

  const transcripts = join(folder, 'transcripts');
  const archive = createTranscriptArchive(transcripts);

  return {
    folder,
    transcripts,
    archive,
    readRaw: (path: string) => readFile(join(transcripts, path)),
    readTexts: async (path: string) => {
      const file = await archive.read(path);

      if (file === null) {
        return null;
      }

      const rows = await Array.fromAsync(file.rows);

      return rows.map((row) => row.text);
    },
    listFiles: () => readdir(transcripts),
    readMode: async (path: string) => {
      const stats = await lstat(path);

      return stats.mode & 0o777;
    },
    streamRows: (rows: readonly TranscriptRow[]) => buildMockRowStream(rows),
    streamRowsThenFail: (rows: readonly TranscriptRow[], error: Error) =>
      buildMockRowStream(rows, error),
  };
}

test('#write writes the header and each row as one gzipped JSON line, and answers its size', async () => {
  const ctx = await setupTest();

  const header = {
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
    record: null,
    exitDetail: 'killed',
  };

  const rows = [
    { role: 'user' as const, text: 'Build the widget.', tools: [], at: 1000 },
    { role: 'assistant' as const, text: 'Done.', tools: [{ name: 'Bash', input: 'ls' }], at: null },
  ];

  const saved = await ctx.archive.write({ header, rows });
  const raw = await ctx.readRaw('s1-fake.jsonl.gz');

  expect({
    saved,
    lines: gunzipSync(raw).toString('utf8'),
  }).toStrictEqual({
    saved: {
      path: 's1-fake.jsonl.gz',
      bytes: raw.byteLength,
      rows: 2,
    },
    lines:
      '{"atcSession":"s1-fake","record":null,"exitDetail":"killed"}\n' +
      '{"role":"user","text":"Build the widget.","tools":[],"at":1000}\n' +
      '{"role":"assistant","text":"Done.","tools":[{"name":"Bash","input":"ls"}],"at":null}\n',
  });
});

test('#write writes the rows of an async iterable as they arrive', async () => {
  const ctx = await setupTest();

  const header = {
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
    record: null,
    exitDetail: null,
  };

  const rows = ctx.streamRows([
    { role: 'user', text: 'First.', tools: [], at: 1 },
    { role: 'assistant', text: 'Second.', tools: [], at: 2 },
  ]);

  const saved = await ctx.archive.write({ header, rows });
  const texts = await ctx.readTexts('s1-fake.jsonl.gz');

  expect([saved.rows, texts]).toStrictEqual([2, ['First.', 'Second.']]);
});

test('#write makes the folder readable by its owner only, and the file too', async () => {
  const ctx = await setupTest();

  const header = {
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
    record: null,
    exitDetail: null,
  };

  await ctx.archive.write({ header, rows: [] });

  const modes = [
    await ctx.readMode(ctx.transcripts),
    await ctx.readMode(join(ctx.transcripts, 's1-fake.jsonl.gz')),
  ];

  expect(modes).toStrictEqual([0o700, 0o600]);
});

test('#write refuses a session id that is no plain file name, and writes nothing', async () => {
  const ctx = await setupTest();

  const header = {
    atcSession: brandSchemas.atcSessionId.parse('../escape'),
    record: null,
    exitDetail: null,
  };

  const [write] = await Promise.allSettled([ctx.archive.write({ header, rows: [] })]);
  const files = await readdir(ctx.folder);

  expect([write, files]).toStrictEqual([
    {
      status: 'rejected',
      reason: expect.objectContaining({ message: expect.stringContaining('no plain file name') }),
    },
    [],
  ]);
});

test('#write leaves no temp file when the rows fail part way', async () => {
  const ctx = await setupTest();

  const header = {
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
    record: null,
    exitDetail: null,
  };

  const fault = new Error('atc gave no answer');

  const rows = ctx.streamRowsThenFail([{ role: 'user', text: 'First.', tools: [], at: 1 }], fault);

  const [write] = await Promise.allSettled([ctx.archive.write({ header, rows })]);
  const files = await ctx.listFiles();

  expect([write, files]).toStrictEqual([{ status: 'rejected', reason: fault }, []]);
});

test('#write leaves no temp file when the rename fails', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.transcripts, 's1-fake.jsonl.gz'), { recursive: true });
  await writeFile(join(ctx.transcripts, 's1-fake.jsonl.gz', 'blocker'), 'x');

  const header = {
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
    record: null,
    exitDetail: null,
  };

  const [write] = await Promise.allSettled([ctx.archive.write({ header, rows: [] })]);
  const files = await ctx.listFiles();

  expect([write.status, files]).toStrictEqual(['rejected', ['s1-fake.jsonl.gz']]);
});

test('#write replaces the file of the session and leaves no temp file', async () => {
  const ctx = await setupTest();

  const header = {
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
    record: null,
    exitDetail: null,
  };

  await ctx.archive.write({ header, rows: [] });
  await ctx.archive.write({ header, rows: [{ role: 'user', text: 'Again.', tools: [], at: 5 }] });

  const files = await ctx.listFiles();
  const texts = await ctx.readTexts('s1-fake.jsonl.gz');

  expect([files, texts]).toStrictEqual([['s1-fake.jsonl.gz'], ['Again.']]);
});

test('#read answers the header and every row of the file', async () => {
  const ctx = await setupTest();

  const header = {
    atcSession: brandSchemas.atcSessionId.parse('s2-fake'),
    record: null,
    exitDetail: 'killed',
  };

  const rows = [
    { role: 'user' as const, text: 'One.', tools: [], at: 1 },
    { role: 'assistant' as const, text: 'Two.', tools: [], at: null },
  ];

  await ctx.archive.write({ header, rows });

  const file = await ctx.archive.read('s2-fake.jsonl.gz');

  invariant(file !== null, 'the archive holds the file');

  expect([file.header, await Array.fromAsync(file.rows)]).toStrictEqual([header, rows]);
});

test('#read parses no row past the one the reader stopped at', async () => {
  const ctx = await setupTest();

  const lines = [
    '{"atcSession":"s2-fake","record":null,"exitDetail":null}',
    '{"role":"user","text":"One.","tools":[],"at":1}',
    '{"role":"user","text":"Two.","tools":[],"at":2}',
    'this line is no JSON',
  ];

  await mkdir(ctx.transcripts);
  await writeFile(join(ctx.transcripts, 's2-fake.jsonl.gz'), gzipSync(`${lines.join('\n')}\n`));

  const file = await ctx.archive.read('s2-fake.jsonl.gz');

  invariant(file !== null, 'the archive holds the file');

  const texts: string[] = [];

  for await (const row of file.rows) {
    texts.push(row.text);
    break;
  }

  expect(texts).toStrictEqual(['One.']);
});

test('#read answers null when no file is at the path', async () => {
  const ctx = await setupTest();
  const file = await ctx.archive.read('s9-fake.jsonl.gz');

  expect(file).toBeNull();
});

test('#read refuses a path that is no plain file name', async () => {
  const ctx = await setupTest();

  expect(ctx.archive.read('../outside.jsonl.gz')).rejects.toThrow(/no plain file name/u);
});

test('#read rejects when a folder sits at the path', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.transcripts, 's3-fake.jsonl.gz'), { recursive: true });

  expect(ctx.archive.read('s3-fake.jsonl.gz')).rejects.toMatchObject({ code: 'EISDIR' });
});

test('#read refuses a path that is a symlink to a file outside the folder', async () => {
  const ctx = await setupTest();

  const lines = [
    '{"atcSession":"s4-fake","record":null,"exitDetail":null}',
    '{"role":"user","text":"Outside.","tools":[],"at":1}',
  ];

  const outside = join(ctx.folder, 'outside.jsonl.gz');

  await writeFile(outside, gzipSync(`${lines.join('\n')}\n`));
  await mkdir(ctx.transcripts);
  await symlink(outside, join(ctx.transcripts, 's4-fake.jsonl.gz'));

  expect(ctx.archive.read('s4-fake.jsonl.gz')).rejects.toMatchObject({ code: 'ELOOP' });
});
