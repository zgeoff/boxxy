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
import type { Client } from '../types.ts';
import { tokenAuth } from './index.ts';

async function setupTest() {
  const folder = createTempDir('boxxy-server-auth');

  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const writer = defineWorker({ name: 'writer', settings: z.object({ prompt: z.string() }) });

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
    serveMCP: () => Promise.resolve(new Response('served')),
  });

  onTestFinished(() => door.stop());

  return {
    startServer: async (tokens: Readonly<Record<string, string>>) => {
      const server = await startServer({
        config: { hostname: '127.0.0.1', port: 0 },
        store,
        bundler: buildSourceBundler(),
        middleware: [tokenAuth({ tokens }), door.middleware],
        plugins: [
          {
            plugin: definePlugin({ name: 'writing', workers: [writer] }),
            hosts: { writer: createScriptedWorker({ starts: [], readings: [] }) },
            functions: {},
          },
        ],
      });

      onTestFinished(() => server.stop());

      return {
        client: (token: string): Client =>
          createORPCClient(
            new RPCLink({
              url: '/rpc',
              origin: server.url,
              headers: { authorization: `Bearer ${token}` },
            }),
          ),
      };
    },
    authorize: (scopes: readonly ('read' | 'write')[]) =>
      authorizeTestClient(door.auth, { scopes }),
    listClients: () => door.admin.listClients(),
    readFacts: () =>
      store.withTransaction((transaction) =>
        transaction.readFacts({ after: 0, through: null, limit: 100 }),
      ),
  };
}

test('it serves a call whose token names a caller', async () => {
  const ctx = await setupTest();
  const server = await ctx.startServer({ owner: 'tok-owner-7f3a' });

  const put = await server.client('tok-owner-7f3a').versions.put({
    commit: '4be1c0de',
    files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
  });

  expect(put).toStrictEqual({
    hash: expect.stringMatching(/^[0-9a-f]{64}$/u),
    manifest: expect.any(Object),
  });
});

test('it refuses a call with a token neither middleware knows, and records only the refusal', async () => {
  const ctx = await setupTest();
  const server = await ctx.startServer({ owner: 'tok-owner-7f3a' });

  const refusal = await server
    .client('tok-stranger-0000')
    .versions.put({
      commit: '4be1c0de',
      files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
    })
    .catch((error: unknown) => error);

  const facts = await ctx.readFacts();

  expect(refusal).toMatchObject({ code: 'call_refused', message: 'no caller' });

  expect(facts).toStrictEqual([
    {
      sequence: 1,
      type: 'call.refused',
      item: null,
      at: expect.any(String),
      version: '',
      try: false,
      name: 'versions.put',
      caller: null,
      target: {},
      reason: 'no caller',
    },
  ]);
});

test('it refuses a write call with an OAuth token that holds only read, and records only the refusal', async () => {
  const ctx = await setupTest();
  const grant = await ctx.authorize(['read']);
  const [client] = await ctx.listClients();

  invariant(client !== undefined, 'the sign-in adds one client');

  const server = await ctx.startServer({ owner: 'tok-owner-7f3a' });

  const refusal = await server
    .client(grant.accessToken)
    .versions.put({
      commit: '4be1c0de',
      files: { 'deployment.js': buildNoteDeployment(), 'prompts/draft.md': 'Draft the note.' },
    })
    .catch((error: unknown) => error);

  const facts = await ctx.readFacts();

  expect(refusal).toMatchObject({
    code: 'call_refused',
    message: 'the token holds no write scope',
  });

  expect(facts).toStrictEqual([
    {
      sequence: 1,
      type: 'call.refused',
      item: null,
      at: expect.any(String),
      version: '',
      try: false,
      name: 'versions.put',
      caller: client.name,
      target: {},
      reason: 'the token holds no write scope',
    },
  ]);
});
