import { expect, onTestFinished, test } from 'bun:test';
import { join } from 'node:path';
import { createPublicDoor } from '@boxxy/auth-oauth';
import { authorizeTestClient } from '@boxxy/auth-oauth/test-utils/authorize-test-client';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { definePlugin, defineWorker } from '@boxxy/kit';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { buildSourceBundler } from '@boxxy/versions/test-utils/build-source-bundler';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { createTempDir } from '@zgeoff/testing/fs';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { startServer } from '../start-server.ts';
import type { Client, RunningServer } from '../types.ts';

// A server behind a public door at https://boxxy.example, with the door's middleware as its only
// middleware. The door hands each MCP request to the server once the server has started.
async function setupTest() {
  const folder = createTempDir('boxxy-server-mcp');

  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const writer = defineWorker({ name: 'writer', settings: z.object({ prompt: z.string() }) });
  const started = Promise.withResolvers<RunningServer>();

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
    middleware: [door.middleware],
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

test('it lists a tool for each procedure the server serves, and nothing else', async () => {
  const ctx = await setupTest();
  const owner = await ctx.signIn(['read']);
  const listed = await ctx.sendMCP(owner.token, 'tools/list', {});

  const namedTool = z.object({ name: z.string() });
  const toolList = z.object({ tools: z.array(namedTool) });
  const names = toolList.parse(listed).tools.map((tool) => tool.name);

  expect(names.toSorted()).toStrictEqual([
    'boxxy_deployment_plan',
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

  expect(facts.find((fact) => fact.type === 'item.filed')).toMatchObject({
    item: 'note/1',
    filedBy: { who: owner.clientName },
  });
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
