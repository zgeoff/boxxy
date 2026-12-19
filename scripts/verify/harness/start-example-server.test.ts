import { expect, test } from 'bun:test';
import path from 'node:path';
import { registerTestCleanup, waitFor } from '@zgeoff/testing';
import { createTempDir } from '@zgeoff/testing/fs';
import { z } from 'zod';
import { readLines } from './read-lines.ts';
import { runBoxxy, spawnCommand } from './run-boxxy.ts';
import { readMCPTools, runMCP, runMCPTool } from './run-mcp.ts';
import type { MCPClientName } from './run-mcp.ts';
import { startExampleServer } from './start-example-server.ts';

async function setupTest() {
  const folder = createTempDir('boxxy-verify').path;

  const server = await startExampleServer(folder);

  // on the temp folder's registry, which runs last first, so the server stops before its folder goes
  registerTestCleanup(() => server.stop());

  const boxxy = async (words: readonly string[]): Promise<unknown> => {
    const result = await runBoxxy(spawnCommand, server.url, words);

    if (result.exitCode !== 0) {
      throw new Error(`boxxy ${words.join(' ')} exited ${result.exitCode}: ${result.stderr}`);
    }

    return JSON.parse(result.stdout);
  };

  const whySchema = z.object({ verdict: z.looseObject({ kind: z.string() }) });

  // waits for the item's stored verdict to leave `waiting`
  const readSettledVerdict = (item: string) =>
    waitFor(
      async () => {
        const answer = await boxxy(['why', item]);

        const why = whySchema.parse(answer);

        if (why.verdict.kind === 'waiting') {
          throw new Error(`${item} is still waiting`);
        }

        return why.verdict;
      },
      { intervalMs: 100, label: `${item} to settle` },
    );

  const signIn = (client: MCPClientName) => ({
    mcpURL: server.mcpURL,
    client,
    signal: AbortSignal.timeout(20_000),
  });

  const listTools = (client: MCPClientName) => runMCP(signIn(client), readMCPTools);

  const callTool = (client: MCPClientName, tool: string, args: Record<string, unknown>) =>
    runMCP(signIn(client), (session) => runMCPTool(session, tool, args));

  const readRecord = () => readLines(path.join(folder, 'record.jsonl'), undefined);

  return { server, boxxy, readSettledVerdict, listTools, callTool, readRecord };
}

test('it carries a filed essay through its outline, a draft race and a proofread item to its end', async () => {
  const ctx = await setupTest();

  await ctx.boxxy([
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

  const verdict = await ctx.readSettledVerdict('essay-tides');

  expect(verdict).toStrictEqual({
    kind: 'end',
    reason: 'published',
    value: {
      text: 'Tides\n\nOpening: Tides\n\nMiddle: Tides\n\nClose: Tides',
      proofread: 'clean',
    },
  });
});

test('it holds a filed essay whose outline is refused', async () => {
  const ctx = await setupTest();

  await ctx.boxxy([
    'item',
    'file',
    '--type',
    'essay',
    '--key',
    'essay-rivers',
    '--title',
    'Every river',
    '--fields',
    '{"topic":"Every river","words":9000}',
  ]);

  const verdict = await ctx.readSettledVerdict('essay-rivers');

  expect(verdict).toStrictEqual({
    kind: 'hold',
    reason: 'outline refused: 9000 words is more than one outline holds (2000)',
    key: 'outline/1',
  });
});

test('it lets the owner register a client and get an enrollment link through the CLI', async () => {
  const ctx = await setupTest();

  const added = await ctx.boxxy([
    'auth',
    'clients',
    'add',
    'Notes app',
    '--redirect-uri',
    'https://notes.example/callback',
  ]);

  const enrolled = await ctx.boxxy(['auth', 'enroll']);
  const listed = await ctx.boxxy(['auth', 'clients', 'list']);

  const doorOrigin = new URL(ctx.server.mcpURL).origin;

  expect({ added, enrolled, listed }).toStrictEqual({
    added: { client: expect.any(String), name: 'Notes app' },
    enrolled: {
      token: expect.any(String),
      link: expect.toStartWith(`${doorOrigin}/`),
    },
    listed: {
      clients: [
        expect.objectContaining({
          name: 'Notes app',
          redirectURIs: ['https://notes.example/callback'],
        }),
      ],
    },
  });
});

test('it signs the agent client in at the door, and the server lists its tools to it', async () => {
  const ctx = await setupTest();
  const listed = await ctx.listTools('agent');

  expect({
    client: listed.client,
    names: listed.tools.map((tool) => tool.name),
  }).toStrictEqual({
    client: 'service:verify-agent',
    names: expect.arrayContaining(['boxxy_item_file', 'boxxy_item_why', 'boxxy_item_send']),
  });
});

test("it files the agent client's memo through the door", async () => {
  const ctx = await setupTest();

  const filed = await ctx.callTool('agent', 'boxxy_item_file', {
    type: 'memo',
    key: 'memo-tides',
    title: 'Tides',
    fields: { text: 'Print the tide tables?' },
  });

  expect(filed).toStrictEqual({
    client: 'service:verify-agent',
    tool: 'boxxy_item_file',
    result: {
      content: [{ type: 'text', text: expect.any(String) }],
      structuredContent: { item: 'memo-tides', filed: true },
    },
  });
});

test("it shows the agent client that a filed memo awaits approve, with the memo's report", async () => {
  const ctx = await setupTest();

  await ctx.callTool('agent', 'boxxy_item_file', {
    type: 'memo',
    key: 'memo-tides',
    title: 'Tides',
    fields: { text: 'Print the tide tables?' },
  });

  const awaited = z.looseObject({ message: z.literal('approve') });

  const awaitedSchema = z.looseObject({
    structuredContent: z.looseObject({ awaits: z.tuple([awaited]) }),
  });

  const why = await waitFor(
    async () => {
      const read = await ctx.callTool('agent', 'boxxy_item_why', { item: 'memo-tides' });

      return awaitedSchema.parse(read.result);
    },
    { intervalMs: 100, label: 'memo-tides to await approve' },
  );

  expect(why.structuredContent.awaits).toStrictEqual([
    {
      message: 'approve',
      schema: expect.any(Object),
      report: {
        key: 'approval/1',
        name: 'approvalNeeded',
        value: { text: 'Print the tide tables?' },
      },
    },
  ]);
});

test("it refuses the read-only client's filing as a tool error, and records the refusal", async () => {
  const ctx = await setupTest();

  const refused = await ctx.callTool('reader', 'boxxy_item_file', {
    type: 'memo',
    key: 'memo-reefs',
    title: 'Reefs',
    fields: { text: 'Print the reef charts?' },
  });

  // the outbox writes the refusal to the record on its next pass, so the read waits for it
  const refusal = z.looseObject({ type: z.literal('call.refused') });
  const refusals = z.array(refusal).min(1);

  const refusalsSchema = z
    .array(z.looseObject({ type: z.string() }))
    .transform((facts) => facts.filter((fact) => fact.type === 'call.refused'))
    .pipe(refusals);

  const read = await waitFor(
    async () => {
      const facts = await ctx.readRecord();

      return refusalsSchema.parse(facts);
    },
    { intervalMs: 100, label: 'the record to hold call.refused' },
  );

  expect({ refused, refusals: read }).toStrictEqual({
    refused: {
      client: 'service:verify-reader',
      tool: 'boxxy_item_file',
      result: {
        content: [{ type: 'text', text: expect.stringContaining('"code":"call_refused"') }],
        isError: true,
      },
    },
    refusals: [expect.objectContaining({ name: 'item.file', caller: 'service:verify-reader' })],
  });
});
