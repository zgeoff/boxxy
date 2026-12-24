import { expect, jest, onTestFinished, test } from 'bun:test';
import { join } from 'node:path';
import { createPublicDoor } from '@boxxy/auth-oauth';
import { authorizeTestClient } from '@boxxy/auth-oauth/test-utils/authorize-test-client';
import { declaredErrors, findDeclaredErrorTool } from '@boxxy/contract';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { definePlugin, defineWorker } from '@boxxy/kit';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { buildSourceBundler } from '@boxxy/versions/test-utils/build-source-bundler';
import {
  CLIENT_CAPABILITIES_META_KEY,
  PROTOCOL_VERSION_META_KEY,
} from '@modelcontextprotocol/server';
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

    // Opens the stream that tells a client when the tool list changes.
    listenMCP: (token: string) =>
      door.answerRequest(
        new Request('https://boxxy.example/mcp', {
          method: 'POST',
          headers: {
            host: 'boxxy.example',
            authorization: `Bearer ${token}`,
            accept: 'application/json, text/event-stream',
            'content-type': 'application/json',
            'mcp-protocol-version': '2026-07-28',
            'mcp-method': 'subscriptions/listen',
          },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'subscriptions/listen',
            params: {
              notifications: { toolsListChanged: true },
              _meta: {
                [PROTOCOL_VERSION_META_KEY]: '2026-07-28',
                [CLIENT_CAPABILITIES_META_KEY]: {},
              },
            },
          }),
        }),
      ),

    readFacts: () =>
      store.withTransaction((transaction) =>
        transaction.readFacts({ after: 0, through: null, limit: 100 }),
      ),
  };
}

test('it sends a keepalive into a quiet listen stream within 5 seconds', async () => {
  const ctx = await setupTest();
  const owner = await ctx.signIn(['read']);

  jest.useFakeTimers();

  onTestFinished(() => {
    jest.useRealTimers();
  });

  const response = await ctx.listenMCP(owner.token);

  const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();

  invariant(reader, 'the listen stream has a body');
  onTestFinished(() => reader.cancel());

  // the first event acknowledges the subscription
  await reader.read();

  jest.advanceTimersByTime(5000);

  const next = await reader.read();

  expect(next).toStrictEqual({ done: false, value: ': keepalive\n\n' });
});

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
    'boxxy_item_types',
    'boxxy_item_why',
    'boxxy_run_cancel',
    'boxxy_run_retry',
    'boxxy_try_file',
    'boxxy_try_get',
    'boxxy_versions_put',
  ]);
});

test("it lists the JSON kinds, object first, as boxxy_item_send's value, with no $ref", async () => {
  const ctx = await setupTest();
  const owner = await ctx.signIn(['read']);
  const listed = await ctx.sendMCP(owner.token, 'tools/list', {});

  const tool = z.object({ name: z.string(), inputSchema: z.unknown() });
  const toolList = z.object({ tools: z.array(tool) });

  const send = toolList
    .parse(listed)
    .tools.find((listedTool) => listedTool.name === 'boxxy_item_send');

  invariant(send !== undefined, 'the tools hold no boxxy_item_send');

  const typed = z.object({ type: z.string() });
  const valueSchema = z.object({ anyOf: z.array(typed) });
  const sendInput = z.object({ properties: z.object({ value: valueSchema }) });
  const value = sendInput.parse(send.inputSchema).properties.value;

  expect({
    kinds: value.anyOf.map((kind) => kind.type),
    hasSchemaReference: JSON.stringify(send.inputSchema).includes('$ref'),
  }).toStrictEqual({
    kinds: ['object', 'array', 'string', 'number', 'boolean', 'null'],
    hasSchemaReference: false,
  });
});

test('it lists each boxxy_try_file parameter at the top level of its input schema', async () => {
  const ctx = await setupTest();
  const owner = await ctx.signIn(['read']);
  const listed = await ctx.sendMCP(owner.token, 'tools/list', {});

  const inputSchema = z.looseObject({ properties: z.record(z.string(), z.unknown()) });
  const tool = z.object({ name: z.string(), inputSchema });
  const tools = z.object({ tools: z.array(tool) }).parse(listed).tools;
  const tryFile = tools.find((listedTool) => listedTool.name === 'boxxy_try_file');

  invariant(tryFile !== undefined, 'the server lists boxxy_try_file');

  const { properties, ...rest } = tryFile.inputSchema;

  expect({ properties: Object.keys(properties).toSorted(), rest }).toStrictEqual({
    properties: ['at', 'body', 'draft', 'fields', 'from', 'title', 'type'],
    rest: {
      type: 'object',
      required: ['draft'],
      additionalProperties: false,
    },
  });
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

  await expect(ctx.client(owner.token).auth.passkey.enroll({})).rejects.toMatchObject({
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

test('it lists each tool with the hints of its effect, and no tool reaches an open world', async () => {
  const ctx = await setupTest();
  const reader = await ctx.signIn(['read']);
  const listed = await ctx.sendMCP(reader.token, 'tools/list', {});

  const annotatedTool = z.object({ name: z.string(), annotations: z.unknown() });
  const toolList = z.object({ tools: z.array(annotatedTool) });

  const annotations = Object.fromEntries(
    toolList.parse(listed).tools.map((tool) => [tool.name, tool.annotations]),
  );

  const read = { readOnlyHint: true, openWorldHint: false };
  const write = { readOnlyHint: false, openWorldHint: false };

  expect(annotations).toStrictEqual({
    boxxy_history_pull: read,
    boxxy_draft_list: read,
    boxxy_try_get: read,
    boxxy_item_get: read,
    boxxy_item_list: read,
    boxxy_item_why: read,
    boxxy_item_types: read,
    boxxy_item_file: { ...write, destructiveHint: false, idempotentHint: true },
    boxxy_item_send: { ...write, destructiveHint: false, idempotentHint: false },
    boxxy_item_edit: { ...write, destructiveHint: true, idempotentHint: true },
    boxxy_item_close: { ...write, destructiveHint: true, idempotentHint: true },
    boxxy_run_retry: { ...write, destructiveHint: false, idempotentHint: false },
    boxxy_run_cancel: { ...write, destructiveHint: true, idempotentHint: true },
    boxxy_draft_put: { ...write, destructiveHint: false, idempotentHint: false },
    boxxy_try_file: { ...write, destructiveHint: false, idempotentHint: false },
    boxxy_versions_put: { ...write, destructiveHint: true, idempotentHint: true },
  });
});

test('it names only listed tools, in each description and as each declared error next step', async () => {
  const ctx = await setupTest();
  const reader = await ctx.signIn(['read']);
  const listed = await ctx.sendMCP(reader.token, 'tools/list', {});

  const describedTool = z.object({ name: z.string(), description: z.string() });
  const tools = z.object({ tools: z.array(describedTool) }).parse(listed).tools;

  const names = new Set(tools.map((tool) => tool.name));

  const named = tools.flatMap((tool) =>
    [...tool.description.matchAll(/boxxy_\w+/gu)].map((match) => `${tool.name}: ${match[0]}`),
  );

  const errorTools = Object.keys(declaredErrors).flatMap((code) => {
    const tool = findDeclaredErrorTool(code);

    return tool === null || tool === undefined ? [] : [`${code}: ${tool}`];
  });

  expect(named.length).toBeGreaterThan(0);
  expect(named.filter((entry) => !names.has(entry.split(': ')[1] ?? ''))).toStrictEqual([]);
  expect(errorTools.filter((entry) => !names.has(entry.split(': ')[1] ?? ''))).toStrictEqual([]);
});

test('it names a tool as a refused tool call next step, and the CLI command over /rpc', async () => {
  const ctx = await setupTest();
  const writer = await ctx.signIn(['read', 'write']);

  const called = await ctx.sendMCP(writer.token, 'tools/call', {
    name: 'boxxy_item_send',
    arguments: { item: 'note/404', message: 'answer', value: 'yes' },
  });

  const textSchema = z.object({ type: z.literal('text'), text: z.string() });
  const errorSchema = z.object({ content: z.tuple([textSchema]), isError: z.literal(true) });
  const [content] = errorSchema.parse(called).content;
  const refusal: unknown = JSON.parse(content.text);

  expect(refusal).toStrictEqual({
    defined: true,
    code: 'item_not_found',
    message: expect.any(String),
    data: { next: 'boxxy_item_list', family: 'refused' },
  });

  await expect(
    ctx.client(writer.token).item.send({ item: 'note/404', message: 'answer', value: 'yes' }),
  ).rejects.toMatchObject({
    code: 'item_not_found',
    data: { next: 'boxxy item list', family: 'refused' },
  });
});

test('it leaves next out of a refused tool call when no tool helps', async () => {
  const ctx = await setupTest();
  const reader = await ctx.signIn(['read']);

  const called = await ctx.sendMCP(reader.token, 'tools/call', {
    name: 'boxxy_item_file',
    arguments: { type: 'note', key: 'note/1', title: 'Draft a note', fields: { brief: 'tea' } },
  });

  const textSchema = z.object({ type: z.literal('text'), text: z.string() });
  const errorSchema = z.object({ content: z.tuple([textSchema]), isError: z.literal(true) });
  const [content] = errorSchema.parse(called).content;
  const refusal: unknown = JSON.parse(content.text);

  expect(refusal).toStrictEqual({
    defined: true,
    code: 'call_refused',
    message: expect.stringContaining('the token holds no write scope'),
    data: { family: 'refused' },
  });
});

test("it lists the live version's item types with boxxy_item_types, each with its flow and the JSON Schema of its fields", async () => {
  const ctx = await setupTest();
  const owner = await ctx.signIn(['read', 'write']);

  const put = await ctx.client(owner.token).versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
  });

  const called = await ctx.sendMCP(owner.token, 'tools/call', {
    name: 'boxxy_item_types',
    arguments: {},
  });

  const textSchema = z.object({ type: z.literal('text'), text: z.string() });
  const resultSchema = z.object({ content: z.tuple([textSchema]) });
  const [content] = resultSchema.parse(called).content;
  const listed: unknown = JSON.parse(content.text);

  expect(listed).toStrictEqual({
    version: put.hash,
    types: [
      {
        name: 'note',
        flow: 'write',
        fields: {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          type: 'object',
          properties: { brief: { type: 'string' } },
          required: ['brief'],
          additionalProperties: false,
        },
      },
    ],
  });
});

test('it lists a routed item type with a null flow', async () => {
  const ctx = await setupTest();
  const owner = await ctx.signIn(['read', 'write']);

  await ctx.client(owner.token).versions.put({
    commit: '4be1c0de',
    files: {
      'deployment.js': buildNoteDeployment({ routed: true }),
      'prompts/draft.md': 'Draft the note.',
    },
  });

  const listed = await ctx.client(owner.token).item.types({});

  expect(listed.types).toStrictEqual([
    { name: 'note', flow: null, fields: expect.objectContaining({ type: 'object' }) },
  ]);
});

test.each([
  [
    'an item type the live version lacks',
    { type: 'idea', key: 'idea/1', title: 'An idea', fields: { brief: 'tea' } },
    'item_type_unknown',
    /^The live version \w+ has no item type idea\.$/u,
  ],
  [
    'fields the item type refuses',
    { type: 'note', key: 'note/1', title: 'Draft a note', fields: { brief: 4 } },
    'fields_refused',
    /^The item type note refuses the fields: fields\.brief: /u,
  ],
])(
  'it refuses a tool call that files %s, names boxxy_item_types as next, and files nothing',
  async (_case, item, code, message) => {
    const ctx = await setupTest();
    const owner = await ctx.signIn(['read', 'write']);

    await ctx.client(owner.token).versions.put({
      commit: '4be1c0de',
      files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
    });

    const called = await ctx.sendMCP(owner.token, 'tools/call', {
      name: 'boxxy_item_file',
      arguments: item,
    });

    const textSchema = z.object({ type: z.literal('text'), text: z.string() });
    const errorSchema = z.object({ content: z.tuple([textSchema]), isError: z.literal(true) });
    const [content] = errorSchema.parse(called).content;
    const refusal: unknown = JSON.parse(content.text);

    expect(refusal).toStrictEqual({
      defined: true,
      code,
      message: expect.stringMatching(message),
      data: { next: 'boxxy_item_types', family: 'usage' },
    });

    const listed = await ctx.client(owner.token).item.list({});

    expect(listed).toStrictEqual({ items: [] });
  },
);
