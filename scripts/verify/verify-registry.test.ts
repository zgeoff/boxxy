import { expect, test } from 'bun:test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/client';
import { registerTestCleanup, waitFor } from '@zgeoff/testing';
import { createTempDir } from '@zgeoff/testing/fs';
import { z } from 'zod';
import { runBoxxyInProcess } from './harness/run-boxxy-in-process.ts';
import { spawnCommand } from './harness/run-boxxy.ts';
import { startExampleServer } from './harness/start-example-server.ts';
import { verifyRegistry } from './verify-registry.ts';

async function setupTest() {
  const folder = createTempDir('boxxy-verify-registry').path;

  const server = await startExampleServer(folder);

  // on the temp folder's registry, which runs last first, so the server stops before its folder goes
  registerTestCleanup(() => server.stop());

  const endpoints = { boxxy: server.url, mcp: server.mcpURL, folder };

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

  // runs one of the registry's doctor checks against the endpoints given, as `bun verify doctor` does
  const runCheck = (name: string, checkEndpoints: Readonly<Record<string, string>>) => {
    const check = verifyRegistry.checks.find((candidate) => candidate.name === name);

    if (check === undefined) {
      throw new Error(`the registry has no check ${name}`);
    }

    return check.run({
      target: 'local',
      access: 'read-write',
      feature: null,
      endpoints: checkEndpoints,
      drivers: {},
      exec: (argv) => spawnCommand(argv),
      evidence: {
        directory: path.join(folder, 'evidence'),
        writeFile: () => Promise.reject(new Error('the checks write no evidence')),
        addFile: () => Promise.reject(new Error('the checks write no evidence')),
      },
      signal: AbortSignal.timeout(10_000),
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

  // runs the CLI in the test process, as the owner, for the setup and read-back around the command
  // under test, and returns the JSON it printed
  const runBoxxyInTest = async (words: readonly string[]): Promise<unknown> => {
    const result = await runBoxxyInProcess(server.url, words);

    if (result.exitCode !== 0) {
      throw new Error(`boxxy ${words.join(' ')} exited ${result.exitCode}: ${result.stderr}`);
    }

    const printed: unknown = JSON.parse(result.stdout);

    return printed;
  };

  return {
    endpoints,
    runCommand,
    runCheck,
    runBoxxyInTest,
    readLinesOnceEnded,
  };
}

test('#boxxy wait shows the verdict of a filed essay once its flow settles', async () => {
  const ctx = await setupTest();

  await ctx.runBoxxyInTest([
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
  ]);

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

  await ctx.runBoxxyInTest([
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
  ]);

  await waitFor(
    async () => {
      const why = await ctx.runBoxxyInTest(['why', 'memo-tides']);

      const awaited = z.looseObject({ message: z.literal('approve') });

      if (!z.looseObject({ awaits: z.tuple([awaited]) }).safeParse(why).success) {
        throw new Error('memo-tides awaits no approve yet');
      }
    },
    { intervalMs: 100, label: 'memo-tides to await approve' },
  );

  const watched = await ctx.runCommand(
    'boxxy watch',
    { forMs: 3000, untilEvents: 1 },
    ctx.endpoints,
  );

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

test('#boxxy watch with ended shows an item that ended after the sequence it is given', async () => {
  const ctx = await setupTest();

  await ctx.runBoxxyInTest([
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
  ]);

  await ctx.runBoxxyInTest(['item', 'close', '--item', 'memo-tides', '--reason', 'Not needed.']);

  const watched = await ctx.runCommand(
    'boxxy watch',
    { forMs: 3000, untilEvents: 1, ended: true, since: 0 },
    ctx.endpoints,
  );

  expect(watched).toStrictEqual({
    exitCode: 0,
    events: [
      {
        kind: 'ended',
        item: 'memo-tides',
        type: 'memo',
        reason: 'Not needed.',
        sequence: expect.any(Number),
      },
    ],
    stderr: '',
  });
});

test('#boxxy watch with since but not ended shows the usage error of the CLI', async () => {
  const ctx = await setupTest();
  const watched = await ctx.runCommand('boxxy watch', { forMs: 2500, since: 5 }, ctx.endpoints);

  expect(watched).toStrictEqual({
    exitCode: 2,
    events: [],
    stderr: expect.stringContaining('Pass --since with --ended only.'),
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

  await expect(waiting).rejects.toThrow();
});

test("#boxxy run passes the CLI's plain text through as text", async () => {
  const ctx = await setupTest();
  const printed = await ctx.runCommand('boxxy run', { words: ['--help'] }, ctx.endpoints);

  expect(printed).toBeString();
});

test('#boxxy reports shows the published report and the bound end fact of the essay given', async () => {
  const ctx = await setupTest();

  await ctx.runBoxxyInTest([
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
  ]);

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

  await ctx.runBoxxyInTest([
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
  ]);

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

  await expect(ctx.runCommand('boxxy record', {}, { ...ctx.endpoints, folder })).rejects.toThrow();
});

test('#boxxy pitch appends the pitch to the file the feed reads, and the source files its essay', async () => {
  const ctx = await setupTest();

  const printed = await ctx.runCommand(
    'boxxy pitch',
    { pitch: 'p1', topic: 'Tides', words: 700 },
    ctx.endpoints,
  );

  // the feed reads the file every 50 ms, so the essay may not exist yet, and `why` refuses it
  const verdict = await waitFor(
    async () => {
      const why = await ctx.runBoxxyInTest(['why', 'pitch/Tides/p1']);

      const settled = z.object({ verdict: z.looseObject({ kind: z.string() }) }).parse(why);

      if (settled.verdict.kind === 'waiting') {
        throw new Error('the essay of the pitch is still waiting');
      }

      return settled.verdict;
    },
    { intervalMs: 100, label: 'the essay of the pitch to settle' },
  );

  expect({ printed, verdict }).toStrictEqual({
    printed: { pitchID: 'p1', topic: 'Tides', words: 700 },
    verdict: expect.objectContaining({ kind: 'end', reason: 'published' }),
  });
});

test('#boxxy mcp call fails with check-failed on a result that breaks the listed output schema', async () => {
  const ctx = await setupTest();

  // An MCP server with no sign-in and one tool, `boxxy_item_file`, whose output schema requires
  // `filed`, and whose every call answers a result without it.
  const tool = {
    name: 'boxxy_item_file',
    inputSchema: { type: 'object' },
    outputSchema: {
      type: 'object',
      properties: { filed: { type: 'boolean' } },
      required: ['filed'],
    },
  };

  const answers: Readonly<Record<string, (params: unknown) => unknown>> = {
    initialize: (params) => ({
      protocolVersion: z.looseObject({ protocolVersion: z.string() }).parse(params).protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: 'broken', version: '0.0.0' },
    }),
    'tools/list': () => ({ tools: [tool] }),
    'tools/call': () => ({
      content: [{ type: 'text', text: '{"item":"memo-1"}' }],
      structuredContent: { item: 'memo-1' },
    }),
  };

  const messageSchema = z.looseObject({
    id: z.union([z.string(), z.number()]).optional(),
    method: z.string(),
    params: z.unknown().optional(),
  });

  const listener = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      // the client's GET for a stream and its DELETE at close
      if (request.method !== 'POST') {
        return new Response(null, { status: 405 });
      }

      const body: unknown = await request.json();

      const message = messageSchema.parse(body);
      const answer = answers[message.method];

      if (message.id === undefined) {
        return new Response(null, { status: 202 });
      }

      const reply =
        answer === undefined
          ? { jsonrpc: '2.0', id: message.id, error: { code: -32_601, message: 'no such method' } }
          : { jsonrpc: '2.0', id: message.id, result: answer(message.params) };

      return Response.json(reply);
    },
  });

  registerTestCleanup(() => listener.stop(true));

  const mcp = `${listener.url.origin}/mcp`;

  const calling = ctx.runCommand(
    'boxxy mcp call',
    { tool: 'boxxy_item_file', arguments: '{"type":"memo"}' },
    { ...ctx.endpoints, mcp },
  );

  await expect(calling).rejects.toMatchObject({
    code: 'check-failed',
    message: expect.stringContaining("does not match the tool's output schema"),
  });
});

test('#boxxy mcp call refuses --arguments that is not a JSON object as a usage error', async () => {
  const ctx = await setupTest();

  const calling = ctx.runCommand(
    'boxxy mcp call',
    { tool: 'boxxy_item_file', arguments: '["memo"]' },
    ctx.endpoints,
  );

  await expect(calling).rejects.toMatchObject({ code: 'usage' });
});

test('#boxxy mcp call fails with check-failed for a tool the server does not list', async () => {
  const ctx = await setupTest();

  const calling = ctx.runCommand('boxxy mcp call', { tool: 'boxxy_item_print' }, ctx.endpoints);

  await expect(calling).rejects.toMatchObject({ code: 'check-failed' });
});

test("#boxxy mcp call shows an unknown message's refusal as the tool's error result", async () => {
  const ctx = await setupTest();

  await ctx.runCommand(
    'boxxy mcp call',
    {
      tool: 'boxxy_item_file',
      arguments: '{"type":"memo","key":"memo-tides","title":"Tides","fields":{"text":"Print?"}}',
    },
    ctx.endpoints,
  );

  const sent = await ctx.runCommand(
    'boxxy mcp call',
    {
      tool: 'boxxy_item_send',
      arguments: '{"item":"memo-tides","message":"reject","value":{}}',
    },
    ctx.endpoints,
  );

  expect(sent).toStrictEqual({
    client: 'service:verify-agent',
    tool: 'boxxy_item_send',
    result: {
      content: [{ type: 'text', text: expect.stringContaining('"code":"message_unknown"') }],
      isError: true,
    },
  });
});

test('#boxxy record names the agent client as the filer of an item filed through MCP and the sender of its message', async () => {
  const ctx = await setupTest();

  await ctx.runCommand(
    'boxxy mcp call',
    {
      tool: 'boxxy_item_file',
      arguments: '{"type":"memo","key":"memo-tides","title":"Tides","fields":{"text":"Print?"}}',
    },
    ctx.endpoints,
  );

  await waitFor(
    async () => {
      const why = await ctx.runCommand(
        'boxxy mcp call',
        { tool: 'boxxy_item_why', arguments: '{"item":"memo-tides"}' },
        ctx.endpoints,
      );

      const awaited = z.looseObject({ message: z.literal('approve') });
      const content = z.looseObject({ awaits: z.tuple([awaited]) });

      z.looseObject({ result: z.looseObject({ structuredContent: content }) }).parse(why);
    },
    { intervalMs: 100, label: 'memo-tides to await approve' },
  );

  await ctx.runCommand(
    'boxxy mcp call',
    {
      tool: 'boxxy_item_send',
      arguments: '{"item":"memo-tides","message":"approve","value":{"approved":true}}',
    },
    ctx.endpoints,
  );

  const lines = await ctx.readLinesOnceEnded('boxxy record', 'memo-tides');

  const facts = z.array(z.looseObject({ type: z.string() })).parse(lines);

  expect(
    facts.filter((fact) => ['item.filed', 'message.received'].includes(fact.type)),
  ).toStrictEqual([
    expect.objectContaining({
      type: 'item.filed',
      filedBy: expect.objectContaining({ who: 'service:verify-agent' }),
    }),
    expect.objectContaining({ type: 'message.received', by: 'service:verify-agent' }),
  ]);
});

test('#mcp passes once the door signs the agent client in and the server lists its tools', async () => {
  const ctx = await setupTest();

  await expect(ctx.runCheck('mcp', ctx.endpoints)).resolves.toBeUndefined();
});

test('#mcp fails when the public door does not answer', async () => {
  const ctx = await setupTest();

  const closed = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() });
  const mcp = `${closed.url.origin}/mcp`;

  await closed.stop(true);

  await expect(ctx.runCheck('mcp', { ...ctx.endpoints, mcp })).rejects.toMatchObject({
    code: 'check-failed',
  });
});

test('#mcp fails when the server at the door lists no tool', async () => {
  const ctx = await setupTest();

  const toolless = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () =>
      Response.json({
        jsonrpc: '2.0',
        id: 0,
        result: {
          protocolVersion: LATEST_PROTOCOL_VERSION,
          capabilities: {},
          serverInfo: { name: 'toolless', version: '0.0.0' },
        },
      }),
  });

  registerTestCleanup(() => toolless.stop(true));

  const mcp = `${toolless.url.origin}/mcp`;

  await expect(ctx.runCheck('mcp', { ...ctx.endpoints, mcp })).rejects.toMatchObject({
    code: 'check-failed',
    message: expect.stringContaining('lists no tool'),
  });
});

test.each([
  { client: 'agent', caller: 'service:verify-agent' },
  { client: 'reader', caller: 'service:verify-reader' },
])(
  '#boxxy mcp tools signs in as $caller for --client $client and lists the served tools',
  async (row) => {
    const ctx = await setupTest();
    const listed = await ctx.runCommand('boxxy mcp tools', { client: row.client }, ctx.endpoints);

    const named = z.looseObject({ name: z.string() });
    const tools = z.object({ client: z.string(), tools: z.array(named) });
    const parsed = tools.parse(listed);

    expect({ client: parsed.client, names: parsed.tools.map((tool) => tool.name) }).toStrictEqual({
      client: row.caller,
      names: expect.arrayContaining(['boxxy_item_file', 'boxxy_item_why', 'boxxy_item_send']),
    });
  },
);

test('#boxxy mcp tools signs in as the agent client when --client is left out', async () => {
  const ctx = await setupTest();
  const listed = await ctx.runCommand('boxxy mcp tools', {}, ctx.endpoints);

  expect(z.looseObject({ client: z.string() }).parse(listed).client).toBe('service:verify-agent');
});

test("#boxxy record shows the call.refused fact of the read-only client's refused filing", async () => {
  const ctx = await setupTest();

  await ctx.runCommand(
    'boxxy mcp call',
    {
      tool: 'boxxy_item_file',
      client: 'reader',
      arguments: '{"type":"memo","key":"memo-reefs","title":"Reefs","fields":{"text":"Print?"}}',
    },
    ctx.endpoints,
  );

  // the outbox writes the refusal to the record on its next pass, so the read waits for it
  const refusal = z.looseObject({ type: z.literal('call.refused') });

  const refusalsSchema = z
    .array(z.looseObject({ type: z.string() }))
    .transform((facts) => facts.filter((fact) => fact.type === 'call.refused'))
    .pipe(z.array(refusal).min(1));

  const refusals = await waitFor(
    async () => {
      const facts = await ctx.runCommand('boxxy record', {}, ctx.endpoints);

      return refusalsSchema.parse(facts);
    },
    { intervalMs: 100, label: 'the record to hold call.refused' },
  );

  expect(refusals).toStrictEqual([
    expect.objectContaining({ item: null, name: 'item.file', caller: 'service:verify-reader' }),
  ]);
});
