import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { authorizeTestClient } from '@zgeoff/mcp-auth/testing';
import { registerTestCleanup } from '@zgeoff/testing';
import { createTempDir } from '@zgeoff/testing/fs';
import { createPublicDoor } from '../http/create-public-door.ts';
import type { GrantScope } from '../utils/types.ts';
import { makeOAuthMiddleware } from './make-oauth-middleware.ts';
import type { OAuthCall } from './make-oauth-middleware.ts';

async function setupTest() {
  const folder = createTempDir('boxxy-oauth-middleware');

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

  registerTestCleanup(() => door.stop());

  const middleware = makeOAuthMiddleware(door.auth.verify);

  return {
    authorize: (scopes: readonly GrantScope[]) => authorizeTestClient(door.auth, { scopes }),
    listClients: () => door.admin.listClients(),

    // the caller the middleware leaves on the call, and its answer
    send: async (effect: GrantScope, token: string, caller?: string) => {
      const call: OAuthCall = {
        effect,
        request: new Request('http://127.0.0.1/rpc', {
          headers: { authorization: `Bearer ${token}` },
        }),
        ...(caller === undefined ? {} : { caller }),
      };

      const answer = await middleware(call, () => Promise.resolve('passed on'));

      return { caller: call.caller, answer };
    },
  };
}

test('it refuses a write call made with a token that holds only read, and names its client', async () => {
  const ctx = await setupTest();
  const grant = await ctx.authorize(['read']);
  const [client] = await ctx.listClients();
  const sent = await ctx.send('write', grant.accessToken);

  expect(sent).toStrictEqual({
    caller: client?.name,
    answer: { kind: 'refused', reason: 'the token holds no write scope' },
  });
});

test('it names the client of a token that holds only read, and passes a read call on', async () => {
  const ctx = await setupTest();
  const grant = await ctx.authorize(['read']);
  const [client] = await ctx.listClients();
  const sent = await ctx.send('read', grant.accessToken);

  expect(sent).toStrictEqual({ caller: client?.name, answer: 'passed on' });
});

test('it passes a write call on for a token that holds write', async () => {
  const ctx = await setupTest();
  const grant = await ctx.authorize(['read', 'write']);
  const [client] = await ctx.listClients();
  const sent = await ctx.send('write', grant.accessToken);

  expect(sent).toStrictEqual({ caller: client?.name, answer: 'passed on' });
});

test('it names no caller and passes the call on for a token the door never issued', async () => {
  const ctx = await setupTest();
  const sent = await ctx.send('write', 'tok-stranger-0000');

  expect(sent).toStrictEqual({ caller: undefined, answer: 'passed on' });
});

test('it leaves a caller already set as it is, whatever the token holds', async () => {
  const ctx = await setupTest();
  const grant = await ctx.authorize(['read']);
  const sent = await ctx.send('write', grant.accessToken, 'lead-agent');

  expect(sent).toStrictEqual({ caller: 'lead-agent', answer: 'passed on' });
});
