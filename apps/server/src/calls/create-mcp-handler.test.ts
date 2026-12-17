import { expect, onTestFinished, test } from 'bun:test';
import { join } from 'node:path';
import { createPublicDoor } from '@boxxy/auth-oauth';
import { authorizeTestClient } from '@boxxy/auth-oauth/test-utils/authorize-test-client';
import { procedures } from '@boxxy/contract';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { definePlugin, defineWorker } from '@boxxy/kit';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { buildSourceBundler } from '@boxxy/versions/test-utils/build-source-bundler';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { waitFor } from '@zgeoff/testing';
import { createTempDir } from '@zgeoff/testing/fs';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { startServer } from '../start-server.ts';
import type { Client, Middleware, RunningServer } from '../types.ts';

// A server behind a public door at https://boxxy.example, with the door's middleware first and a
// middleware the test sets second. The door hands each MCP request to the server once the server
// has started.
async function setupTest() {
  const folder = createTempDir('boxxy-server-mcp');

  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const writer = defineWorker({ name: 'writer', settings: z.object({ prompt: z.string() }) });
  const started = Promise.withResolvers<RunningServer>();
  let later: Middleware | undefined;

  const door = await createPublicDoor({
    publicURL: 'https://boxxy.example',
    hostname: '127.0.0.1',
    dbPath: join(folder.path, 'auth.db'),
    trustForwardedFrom: [],
    writeSecurityLine: () => {},
    onSweepError: (error) => {
      throw error;
    },
    readPeer: () => '127.0.0.1',
    serveMCP: async (request, authInfo) => {
      const server = await started.promise;

      return server.serveMCP(request, authInfo);
    },
  });

  onTestFinished(() => door.stop());

  const server = await startServer({
    config: { hostname: '127.0.0.1', port: 0 },
    store,
    bundler: buildSourceBundler(),
    authDoor: door,
    middleware: [door.middleware, (call, next) => later?.(call, next) ?? next()],
    plugins: [
      {
        plugin: definePlugin({ name: 'writing', workers: [writer] }),
        hosts: { writer: createScriptedWorker({ starts: [], readings: [] }) },
        functions: {},
      },
    ],
  });

  onTestFinished(() => server.stop());

  started.resolve(server);

  return {
    server,
    setLaterMiddleware: (middleware: Middleware) => {
      later = middleware;
    },
    signIn: async (scopes: readonly ('read' | 'write')[]) => {
      const grant = await authorizeTestClient(door.auth, { scopes });
      const [client] = await door.admin.listClients();

      invariant(client !== undefined, 'the sign-in adds one client');

      return { token: grant.accessToken, clientName: client.name };
    },
    client: (token: string): Client =>
      createORPCClient(
        new RPCLink({
          url: '/rpc',
          origin: server.url,
          headers: { authorization: `Bearer ${token}` },
        }),
      ),

    // Sends one JSON-RPC request to the door's MCP endpoint, and answers its JSON-RPC result, which
    // comes as the last event of a stream.
    sendMCP: async (token: string, method: string, params: Readonly<Record<string, unknown>>) => {
      const response = await door.answerRequest(
        new Request('https://boxxy.example/mcp', {
          method: 'POST',
          headers: {
            host: 'boxxy.example',
            authorization: `Bearer ${token}`,
            accept: 'application/json, text/event-stream',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        }),
      );

      const text = await response.text();

      const data = text.split('\n').findLast((line) => line.startsWith('data: ')) ?? text;
      const body: unknown = JSON.parse(data.replace(/^data: /u, ''));

      return z.object({ result: z.unknown() }).parse(body).result;
    },
    readFacts: () =>
      store.withTransaction((transaction) =>
        transaction.readFacts({ after: 0, through: null, limit: 100 }),
      ),
  };
}

test('it lists a tool for each served procedure but the plan, and nothing else', async () => {
  const ctx = await setupTest();
  const owner = await ctx.signIn(['read']);
  const listed = await ctx.sendMCP(owner.token, 'tools/list', {});

  const namedTool = z.object({ name: z.string() });
  const toolList = z.object({ tools: z.array(namedTool) });
  const names = toolList.parse(listed).tools.map((tool) => tool.name);

  expect(names.toSorted()).toStrictEqual([
    'boxxy_draft_list',
    'boxxy_draft_put',
    'boxxy_history_pull',
    'boxxy_item_close',
    'boxxy_item_edit',
    'boxxy_item_file',
    'boxxy_item_get',
    'boxxy_item_list',
    'boxxy_item_send',
    'boxxy_item_why',
    'boxxy_run_cancel',
    'boxxy_run_retry',
    'boxxy_try_file',
    'boxxy_try_get',
    'boxxy_versions_put',
  ]);
});

test('it marks the read tools read-only, and only the close and the cancel destructive', async () => {
  const ctx = await setupTest();
  const owner = await ctx.signIn(['read']);
  const listed = await ctx.sendMCP(owner.token, 'tools/list', {});

  const annotatedTool = z.object({ name: z.string(), annotations: z.unknown() });
  const toolList = z.object({ tools: z.array(annotatedTool) });

  const annotations = Object.fromEntries(
    toolList.parse(listed).tools.map((tool) => [tool.name, tool.annotations]),
  );

  expect(annotations).toStrictEqual({
    boxxy_draft_list: { readOnlyHint: true, destructiveHint: false },
    boxxy_draft_put: { readOnlyHint: false, destructiveHint: false },
    boxxy_history_pull: { readOnlyHint: true, destructiveHint: false },
    boxxy_item_close: { readOnlyHint: false, destructiveHint: true },
    boxxy_item_edit: { readOnlyHint: false, destructiveHint: false },
    boxxy_item_file: { readOnlyHint: false, destructiveHint: false },
    boxxy_item_get: { readOnlyHint: true, destructiveHint: false },
    boxxy_item_list: { readOnlyHint: true, destructiveHint: false },
    boxxy_item_send: { readOnlyHint: false, destructiveHint: false },
    boxxy_item_why: { readOnlyHint: true, destructiveHint: false },
    boxxy_run_cancel: { readOnlyHint: false, destructiveHint: true },
    boxxy_run_retry: { readOnlyHint: false, destructiveHint: false },
    boxxy_try_file: { readOnlyHint: false, destructiveHint: false },
    boxxy_try_get: { readOnlyHint: true, destructiveHint: false },
    boxxy_versions_put: { readOnlyHint: false, destructiveHint: false },
  });
});

test("it gives each tool the read-only hint that its procedure's effect in the contract says", async () => {
  const ctx = await setupTest();
  const owner = await ctx.signIn(['read']);
  const listed = await ctx.sendMCP(owner.token, 'tools/list', {});

  const hintedTool = z.object({
    name: z.string(),
    annotations: z.object({ readOnlyHint: z.boolean() }),
  });

  const toolList = z.object({ tools: z.array(hintedTool) });
  const tools = toolList.parse(listed).tools;

  const effects = Object.fromEntries(
    Object.entries(procedures).map(([name, info]) => [
      `boxxy_${name.replaceAll('.', '_')}`,
      info.effect,
    ]),
  );

  expect(tools.map((tool) => [tool.name, tool.annotations.readOnlyHint])).toStrictEqual(
    tools.map((tool) => [tool.name, effects[tool.name] === 'read']),
  );
});

test('it lists no auth tool, and refuses the auth procedures on /rpc to a token the door issued', async () => {
  const ctx = await setupTest();
  const owner = await ctx.signIn(['read', 'write']);

  // an install's middleware names the signed-in owner
  ctx.setLaterMiddleware((call, next) => {
    call.caller = 'owner';

    return next();
  });

  const listed = await ctx.sendMCP(owner.token, 'tools/list', {});

  const namedTool = z.object({ name: z.string() });
  const toolList = z.object({ tools: z.array(namedTool) });
  const names = toolList.parse(listed).tools.map((tool) => tool.name);

  expect(names.filter((name) => name.includes('auth'))).toStrictEqual([]);

  expect(ctx.client(owner.token).auth.enroll({})).rejects.toMatchObject({
    code: 'door_token_refused',
  });
});

test('it runs a tool call with an owner token through the chain, and its fact names the client', async () => {
  const ctx = await setupTest();
  const owner = await ctx.signIn(['read', 'write']);

  await ctx.client(owner.token).versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
  });

  const called = await ctx.sendMCP(owner.token, 'tools/call', {
    name: 'boxxy_item_file',
    arguments: { type: 'note', key: 'note/1', title: 'Draft a note', fields: { brief: 'tea' } },
  });

  const facts = await ctx.readFacts();

  expect(called).toStrictEqual({
    content: [{ type: 'text', text: expect.any(String) }],
    structuredContent: { item: 'note/1', filed: true },
  });

  expect(facts.filter((fact) => fact.type === 'item.filed')).toStrictEqual([
    {
      sequence: 1,
      type: 'item.filed',
      item: 'note/1',
      at: expect.any(String),
      version: expect.any(String),
      try: false,
      itemType: 'note',
      flow: 'write',
      runsOn: 'live',
      copyOf: null,
      filedBy: { by: 'person', who: owner.clientName },
    },
  ]);
});

test('it refuses a write tool call with a token that holds only read, and records the refusal', async () => {
  const ctx = await setupTest();
  const reader = await ctx.signIn(['read']);

  const called = await ctx.sendMCP(reader.token, 'tools/call', {
    name: 'boxxy_item_file',
    arguments: { type: 'note', key: 'note/1', title: 'Draft a note', fields: { brief: 'tea' } },
  });

  const facts = await ctx.readFacts();

  expect(called).toStrictEqual({
    content: [{ type: 'text', text: expect.stringContaining('the token holds no write scope') }],
    isError: true,
  });

  expect(facts).toStrictEqual([
    {
      sequence: 1,
      type: 'call.refused',
      item: null,
      at: expect.any(String),
      version: '',
      try: false,
      name: 'item.file',
      caller: reader.clientName,
      target: { itemType: 'note' },
      reason: 'the token holds no write scope',
    },
  ]);
});

test('it records a refusal by a middleware after the door for a tool call with a write token', async () => {
  const ctx = await setupTest();
  const writer = await ctx.signIn(['read', 'write']);

  ctx.setLaterMiddleware((call, next) =>
    call.name === 'item.file'
      ? Promise.resolve({ kind: 'refused', reason: 'no new notes today' })
      : next(),
  );

  const called = await ctx.sendMCP(writer.token, 'tools/call', {
    name: 'boxxy_item_file',
    arguments: { type: 'note', key: 'note/1', title: 'Draft a note', fields: { brief: 'tea' } },
  });

  const facts = await ctx.readFacts();

  expect(called).toStrictEqual({
    content: [{ type: 'text', text: expect.stringContaining('no new notes today') }],
    isError: true,
  });

  expect(facts).toStrictEqual([
    {
      sequence: 1,
      type: 'call.refused',
      item: null,
      at: expect.any(String),
      version: '',
      try: false,
      name: 'item.file',
      caller: writer.clientName,
      target: { itemType: 'note' },
      reason: 'no new notes today',
    },
  ]);
});

test('it waits for a tool call in flight before it stops', async () => {
  const ctx = await setupTest();
  const reader = await ctx.signIn(['read']);

  const entered = Promise.withResolvers<void>();
  const held = Promise.withResolvers<void>();
  const events: string[] = [];

  ctx.setLaterMiddleware(async (_call, next) => {
    entered.resolve();

    await held.promise;

    const answer = await next();

    events.push('answered');

    return answer;
  });

  const listed = ctx.sendMCP(reader.token, 'tools/call', {
    name: 'boxxy_item_list',
    arguments: {},
  });

  await entered.promise;

  const stopped = (async () => {
    await ctx.server.stop();

    events.push('stopped');
  })();

  await waitFor(async () => {
    await expect(ctx.sendMCP(reader.token, 'tools/list', {})).toReject();
  });

  held.resolve();

  await Promise.all([listed, stopped]);

  expect(events).toStrictEqual(['answered', 'stopped']);
});

test('it refuses a tool call that starts after it begins to stop', async () => {
  const ctx = await setupTest();
  const reader = await ctx.signIn(['read']);

  const reached: string[] = [];

  ctx.setLaterMiddleware((call, next) => {
    reached.push(call.name);

    return next();
  });

  const body = new TransformStream<Uint8Array, Uint8Array>();

  const answered = ctx.server.serveMCP(
    new Request('https://boxxy.example/mcp', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${reader.token}`,
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
      },
      body: body.readable,
      duplex: 'half',
    }),
    {
      token: reader.token,
      clientId: reader.clientName,
      scopes: ['read'],
      resourceMetadataUrl: 'https://boxxy.example/.well-known/oauth-protected-resource',
    },
  );

  await ctx.server.stop();

  const writer = body.writable.getWriter();

  await writer.write(
    new TextEncoder().encode(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'boxxy_item_list', arguments: {} },
      }),
    ),
  );

  await writer.close();

  const response = await answered;
  const text = await response.text();

  const data = text.split('\n').findLast((line) => line.startsWith('data: ')) ?? text;

  expect(JSON.parse(data.replace(/^data: /u, ''))).toMatchObject({ result: { isError: true } });
  expect(reached).toStrictEqual([]);
});
