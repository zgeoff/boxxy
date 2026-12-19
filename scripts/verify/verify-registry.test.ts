import { expect, test } from 'bun:test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { registerTestCleanup, waitFor } from '@zgeoff/testing';
import { createTempDir } from '@zgeoff/testing/fs';
import { z } from 'zod';
import { spawnCommand } from './harness/run-boxxy.ts';
import { startExampleServer } from './harness/start-example-server.ts';
import { verifyRegistry } from './verify-registry.ts';

async function setupTest() {
  const folder = createTempDir('boxxy-verify-registry').path;

  const server = await startExampleServer(folder);

  // on the temp folder's registry, which runs last first, so the server stops before its folder goes
  registerTestCleanup(() => server.stop());

  const endpoints = { boxxy: server.url, folder };

  // runs one of the registry's own commands against the endpoints given, as `bun verify` does
  const runCommand = (
    commandPath: string,
    raw: unknown,
    commandEndpoints: Readonly<Record<string, string>>,
    signal: AbortSignal = AbortSignal.timeout(30_000),
  ): Promise<unknown> => {
    const command = verifyRegistry.commands.get(commandPath);

    if (command?.kind !== 'repo') {
      throw new Error(`the registry has no command ${commandPath}`);
    }

    const prepared = command.prepare(raw);

    if (!prepared.ok) {
      throw new Error(prepared.message);
    }

    return prepared.prepared.run({
      target: 'local',
      access: 'read-write',
      feature: null,
      endpoints: commandEndpoints,
      drivers: {},
      exec: (argv) => spawnCommand(argv),
      evidence: {
        directory: path.join(folder, 'evidence'),
        writeFile: () => Promise.reject(new Error('these commands write no evidence')),
        addFile: () => Promise.reject(new Error('these commands write no evidence')),
      },
      signal,
      emit: () => {},
    });
  };

  const lineSchema = z.looseObject({
    type: z.string().optional(),
    fact: z.looseObject({ type: z.string() }).optional(),
  });

  // The outbox writes the record and the reports after the item ends, so the read asks again until
  // the item's end is in the file.
  const readLinesOnceEnded = (commandPath: string, item: string) =>
    waitFor(
      async () => {
        const read = await runCommand(commandPath, { item }, endpoints);

        const lines = z.array(lineSchema).parse(read);

        if (!lines.some((line) => (line.fact?.type ?? line.type) === 'item.ended')) {
          throw new Error(`${commandPath} shows no end of ${item} yet`);
        }

        return lines;
      },
      { intervalMs: 100, label: `${commandPath} to show the end of ${item}` },
    );

  return { endpoints, runCommand, readLinesOnceEnded };
}

test('#boxxy wait shows the verdict of a filed essay once its flow settles', async () => {
  const ctx = await setupTest();

  await ctx.runCommand(
    'boxxy run',
    {
      words: [
        'item',
        'file',
        '--type',
        'essay',
        '--key',
        'essay-tides',
        '--title',
        'Tides',
        '--fields',
        '{"topic":"Tides","words":800}',
      ],
    },
    ctx.endpoints,
  );

  const answer = await ctx.runCommand('boxxy wait', { item: 'essay-tides' }, ctx.endpoints);

  expect(z.looseObject({ verdict: z.unknown() }).parse(answer).verdict).toStrictEqual({
    kind: 'end',
    reason: 'published',
    value: {
      text: 'Tides\n\nOpening: Tides\n\nMiddle: Tides\n\nClose: Tides',
      proofread: 'clean',
    },
  });
});

test('#boxxy watch shows the memo that awaits approval, and the exit code of the Ctrl-C', async () => {
  const ctx = await setupTest();

  await ctx.runCommand(
    'boxxy run',
    {
      words: [
        'item',
        'file',
        '--type',
        'memo',
        '--key',
        'memo-tides',
        '--title',
        'Tides',
        '--fields',
        '{"text":"Print the tide tables?"}',
      ],
    },
    ctx.endpoints,
  );

  await waitFor(
    async () => {
      const why = await ctx.runCommand(
        'boxxy run',
        { words: ['why', 'memo-tides'] },
        ctx.endpoints,
      );

      const awaited = z.looseObject({ message: z.literal('approve') });

      if (!z.looseObject({ awaits: z.tuple([awaited]) }).safeParse(why).success) {
        throw new Error('memo-tides awaits no approve yet');
      }
    },
    { intervalMs: 100, label: 'memo-tides to await approve' },
  );

  const watched = await ctx.runCommand('boxxy watch', { forMs: 2500 }, ctx.endpoints);

  expect(watched).toStrictEqual({
    exitCode: 0,
    events: [
      {
        kind: 'waiting',
        item: 'memo-tides',
        message: 'approve',
        report: {
          key: 'approval/1',
          name: 'approvalNeeded',
          value: { text: 'Print the tide tables?' },
        },
      },
    ],
    stderr: '',
  });
});

test('#boxxy wait stops at its deadline when the server never answers', async () => {
  const ctx = await setupTest();

  const silent = Bun.listen({
    hostname: '127.0.0.1',
    port: 0,
    socket: { data: () => {} },
  });

  registerTestCleanup(() => {
    silent.stop(true);
  });

  const waiting = ctx.runCommand(
    'boxxy wait',
    { item: 'essay-tides' },
    { ...ctx.endpoints, boxxy: `http://127.0.0.1:${silent.port}` },
    AbortSignal.timeout(200),
  );

  expect(waiting).rejects.toThrow();
});

test("#boxxy run passes the CLI's plain text through as text", async () => {
  const ctx = await setupTest();
  const printed = await ctx.runCommand('boxxy run', { words: ['--help'] }, ctx.endpoints);

  expect(printed).toBeString();
});

test('#boxxy reports shows the published report and the bound end fact of the essay given', async () => {
  const ctx = await setupTest();

  await ctx.runCommand(
    'boxxy run',
    {
      words: [
        'item',
        'file',
        '--type',
        'essay',
        '--key',
        'essay-tides',
        '--title',
        'Tides',
        '--fields',
        '{"topic":"Tides","words":800}',
      ],
    },
    ctx.endpoints,
  );

  const lines = await ctx.readLinesOnceEnded('boxxy reports', 'essay-tides');

  expect(lines).toStrictEqual([
    {
      kind: 'report',
      sequence: expect.any(Number),
      item: 'essay-tides',
      itemType: 'essay',
      key: 'published/1',
      report: 'published',
      value: {
        text: 'Tides\n\nOpening: Tides\n\nMiddle: Tides\n\nClose: Tides',
        proofread: 'clean',
      },
    },
    {
      kind: 'fact',
      fact: {
        sequence: expect.any(Number),
        type: 'item.ended',
        item: 'essay-tides',
        at: expect.any(String),
        version: expect.any(String),
        try: false,
        reason: 'published',
        value: {
          text: 'Tides\n\nOpening: Tides\n\nMiddle: Tides\n\nClose: Tides',
          proofread: 'clean',
        },
      },
    },
  ]);
});

test('#boxxy record keeps only the facts about the item given, its end among them', async () => {
  const ctx = await setupTest();

  await ctx.runCommand(
    'boxxy run',
    {
      words: [
        'item',
        'file',
        '--type',
        'essay',
        '--key',
        'essay-tides',
        '--title',
        'Tides',
        '--fields',
        '{"topic":"Tides","words":800}',
      ],
    },
    ctx.endpoints,
  );

  const lines = await ctx.readLinesOnceEnded('boxxy record', 'essay-tides');

  const facts = z.array(z.looseObject({ type: z.string(), item: z.string() })).parse(lines);

  expect({
    items: new Set(facts.map((fact) => fact.item)),
    ends: facts.filter((fact) => fact.type === 'item.ended'),
  }).toStrictEqual({
    items: new Set(['essay-tides']),
    ends: [
      {
        sequence: expect.any(Number),
        type: 'item.ended',
        item: 'essay-tides',
        at: expect.any(String),
        version: expect.any(String),
        try: false,
        reason: 'published',
        value: {
          text: 'Tides\n\nOpening: Tides\n\nMiddle: Tides\n\nClose: Tides',
          proofread: 'clean',
        },
      },
    ],
  });
});

test('#boxxy record shows no facts before the sink writes its file', async () => {
  const ctx = await setupTest();

  const folder = createTempDir('boxxy-verify-unwritten').path;

  const facts = await ctx.runCommand('boxxy record', {}, { ...ctx.endpoints, folder });

  expect(facts).toStrictEqual([]);
});

test('#boxxy record keeps the facts of the item given past a fact about no item', async () => {
  const ctx = await setupTest();

  const folder = createTempDir('boxxy-verify-no-item').path;

  const refused = {
    sequence: 1,
    type: 'call.refused',
    item: null,
    at: '2026-01-02T03:04:05.000Z',
    version: '',
    try: false,
    name: 'item.list',
    caller: null,
    target: {},
    reason: 'no token',
  };

  const filed = { sequence: 2, type: 'item.filed', item: 'essay-reefs' };

  await Bun.write(
    path.join(folder, 'record.jsonl'),
    `${JSON.stringify(refused)}\n${JSON.stringify(filed)}\n`,
  );

  const facts = await ctx.runCommand(
    'boxxy record',
    { item: 'essay-reefs' },
    { ...ctx.endpoints, folder },
  );

  expect(facts).toStrictEqual([filed]);
});

test('#boxxy record fails when the record file cannot be read', async () => {
  const ctx = await setupTest();

  const folder = createTempDir('boxxy-verify-unreadable').path;

  await mkdir(path.join(folder, 'record.jsonl'));

  expect(ctx.runCommand('boxxy record', {}, { ...ctx.endpoints, folder })).rejects.toThrow();
});

test('#boxxy pitch appends the pitch to the file the feed reads, and the source files its essay', async () => {
  const ctx = await setupTest();

  const printed = await ctx.runCommand(
    'boxxy pitch',
    { pitch: 'p1', topic: 'Tides', words: 700 },
    ctx.endpoints,
  );

  // the feed reads the file every 50 ms, so the essay may not exist yet
  const answer = await waitFor(
    () => ctx.runCommand('boxxy wait', { item: 'pitch/Tides/p1' }, ctx.endpoints),
    { intervalMs: 100, label: 'the essay of the pitch' },
  );

  expect({
    printed,
    verdict: z.looseObject({ verdict: z.unknown() }).parse(answer).verdict,
  }).toStrictEqual({
    printed: { pitchID: 'p1', topic: 'Tides', words: 700 },
    verdict: expect.objectContaining({ kind: 'end', reason: 'published' }),
  });
});
