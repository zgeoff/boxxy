import { expect, onTestFinished, test } from 'bun:test';
import { join } from 'node:path';
import { createPublicDoor } from '@boxxy/auth-oauth';
import { authorizeTestClient } from '@boxxy/auth-oauth/test-utils/authorize-test-client';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { buildSourceBundler } from '@boxxy/versions/test-utils/build-source-bundler';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { createTempDir } from '@zgeoff/testing/fs';
import { startServer } from '../start-server.ts';
import type { Client } from '../types.ts';

// A server behind a public door on a temp database, and one with no door. A middleware names the caller from the
// `x-caller` header, the way an install's authentication does, and leaves the `Authorization`
// header for the server's door-token check.
async function setupTest() {
  const folder = createTempDir('boxxy-server-auth');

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
    serveMCP: () => Promise.resolve(new Response('no MCP here', { status: 404 })),
  });

  onTestFinished(() => door.stop());

  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  const server = await startServer({
    config: { hostname: '127.0.0.1', port: 0 },
    store,
    bundler: buildSourceBundler(),
    authDoor: door,
    middleware: [
      (call, next) => {
        call.caller ??= call.request.headers.get('x-caller') ?? 'owner';

        return next();
      },
    ],
    plugins: [],
  });

  onTestFinished(() => server.stop());

  // a second server with no public door, for the refusals a server without one gives
  const serverWithoutDoor = await startServer({
    config: { hostname: '127.0.0.1', port: 0 },
    store,
    bundler: buildSourceBundler(),
    middleware: [
      (call, next) => {
        call.caller ??= call.request.headers.get('x-caller') ?? 'owner';

        return next();
      },
    ],
    plugins: [],
  });

  onTestFinished(() => serverWithoutDoor.stop());

  const clientAs = (caller: string, token?: string, origin = server.url): Client =>
    createORPCClient(
      new RPCLink({
        url: '/rpc',
        origin,
        headers: {
          'x-caller': caller,
          ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
        },
      }),
    );

  return {
    door,
    owner: clientAs('owner'),
    leadAgent: clientAs('lead-agent'),
    ownerWithToken: (token: string) => clientAs('owner', token),
    withoutDoor: {
      owner: clientAs('owner', undefined, serverWithoutDoor.url),
      leadAgent: clientAs('lead-agent', undefined, serverWithoutDoor.url),
    },
    readFacts: () =>
      store.withTransaction((transaction) =>
        transaction.readFacts({ after: 0, through: null, limit: 100 }),
      ),
  };
}

test('it gives the owner a one-time enrollment link on the door', async () => {
  const ctx = await setupTest();
  const enrollment = await ctx.owner.auth.passkey.enroll({});

  expect(enrollment).toStrictEqual({
    token: expect.stringMatching(/./u),
    link: expect.stringContaining(`token=${enrollment.token}`),
  });

  const opened = await ctx.door.answerRequest(
    new Request(enrollment.link, { headers: { host: 'boxxy.example' } }),
  );

  expect({
    link: enrollment.link.startsWith('https://boxxy.example/'),
    opened: opened.status,
  }).toStrictEqual({
    link: true,
    opened: 200,
  });
});

test('it lets the owner add a client, list it, and remove it', async () => {
  const ctx = await setupTest();

  const added = await ctx.owner.auth.client.add({
    name: 'Notes app',
    redirectURIs: ['https://notes.example/callback'],
  });

  const listed = await ctx.owner.auth.client.list({});
  const removed = await ctx.owner.auth.client.remove({ client: added.client });
  const removedAgain = await ctx.owner.auth.client.remove({ client: added.client });
  const listedAfter = await ctx.owner.auth.client.list({});

  expect({ added, listed, removed, removedAgain, listedAfter }).toStrictEqual({
    added: { client: expect.any(String), name: 'Notes app' },
    listed: {
      clients: [
        {
          client: added.client,
          name: 'Notes app',
          redirectURIs: ['https://notes.example/callback'],
          createdAt: expect.any(String),
        },
      ],
    },
    removed: { removed: true },
    removedAgain: { removed: false },
    listedAfter: { clients: [] },
  });
});

test('it lets the owner list a grant and revoke it', async () => {
  const ctx = await setupTest();
  const signedIn = await authorizeTestClient(ctx.door.auth, { scopes: ['read'] });
  const listed = await ctx.owner.auth.grant.list({});

  const [grant] = listed.grants;

  expect(grant).toBeDefined();

  const revoked = await ctx.owner.auth.grant.remove({ grant: grant?.grant ?? '' });
  const revokedAgain = await ctx.owner.auth.grant.remove({ grant: grant?.grant ?? '' });
  const listedAfter = await ctx.owner.auth.grant.list({});

  expect({
    token: signedIn.accessToken.length > 0,
    grant,
    revoked,
    revokedAgain,
    listedAfter,
  }).toStrictEqual({
    token: true,
    grant: {
      grant: expect.any(String),
      client: expect.any(String),
      clientName: expect.any(String),
      scopes: ['read'],
      createdAt: expect.any(String),
      lastUsedAt: null,
    },
    revoked: { revoked: true },
    revokedAgain: { revoked: false },
    listedAfter: { grants: [] },
  });
});

test.each([
  ['auth.passkey.enroll', (client: Client) => client.auth.passkey.enroll({})],
  [
    'auth.client.add',
    (client: Client) =>
      client.auth.client.add({
        name: 'Notes app',
        redirectURIs: ['https://notes.example/callback'],
      }),
  ],
  ['auth.client.list', (client: Client) => client.auth.client.list({})],
  ['auth.client.remove', (client: Client) => client.auth.client.remove({ client: 'cl_1' })],
  ['auth.grant.list', (client: Client) => client.auth.grant.list({})],
  ['auth.grant.remove', (client: Client) => client.auth.grant.remove({ grant: 'gr_1' })],
])(
  'it refuses %s for a caller other than the owner, and writes the refusal fact',
  async (name, call) => {
    const ctx = await setupTest();

    await expect(call(ctx.leadAgent)).rejects.toMatchObject({
      code: 'owner_only',
      message: "Only the owner manages the public door's sign-in.",
      data: { next: 'boxxy --help', family: 'refused' },
    });

    const facts = await ctx.readFacts();
    const clients = await ctx.door.admin.listClients();

    expect({ facts, clients }).toStrictEqual({
      facts: [
        {
          sequence: 1,
          type: 'call.refused',
          item: null,
          at: expect.any(String),
          version: '',
          try: false,
          name,
          caller: 'lead-agent',
          target: {},
          reason: 'owner only',
        },
      ],
      clients: [],
    });
  },
);

test('it refuses a second client of the same name with client_name_taken', async () => {
  const ctx = await setupTest();

  await ctx.owner.auth.client.add({
    name: 'Notes app',
    redirectURIs: ['https://notes.example/callback'],
  });

  const addAgain = ctx.owner.auth.client.add({
    name: 'Notes app',
    redirectURIs: ['https://notes.example/callback'],
  });

  await expect(addAgain).rejects.toMatchObject({
    code: 'client_name_taken',
    message: "A client is already named 'Notes app'. Pick another name.",
    data: { next: 'boxxy auth client list', family: 'refused' },
  });
});

test('it refuses a client with a bad redirect URI with client_refused, and the door message', async () => {
  const ctx = await setupTest();
  const answer = await ctx.door.admin.addClient('Notes app', ['not a uri']);

  expect(answer).toStrictEqual({ kind: 'refused', message: expect.any(String) });

  await expect(
    ctx.owner.auth.client.add({ name: 'Notes app', redirectURIs: ['not a uri'] }),
  ).rejects.toMatchObject({
    code: 'client_refused',
    message: answer.kind === 'refused' ? answer.message : '',
    data: { next: 'boxxy auth client add --help', family: 'usage' },
  });
});

test.each([
  ['auth.passkey.enroll', (client: Client) => client.auth.passkey.enroll({})],
  [
    'auth.client.add',
    (client: Client) =>
      client.auth.client.add({
        name: 'Notes app',
        redirectURIs: ['https://notes.example/callback'],
      }),
  ],
  ['auth.client.list', (client: Client) => client.auth.client.list({})],
  ['auth.client.remove', (client: Client) => client.auth.client.remove({ client: 'cl_1' })],
  ['auth.grant.list', (client: Client) => client.auth.grant.list({})],
  ['auth.grant.remove', (client: Client) => client.auth.grant.remove({ grant: 'gr_1' })],
])(
  'it refuses %s to the owner with door_token_refused when the token is one the door issued',
  async (name, call) => {
    const ctx = await setupTest();
    const signedIn = await authorizeTestClient(ctx.door.auth, { scopes: ['read', 'write'] });

    await expect(call(ctx.ownerWithToken(signedIn.accessToken))).rejects.toMatchObject({
      code: 'door_token_refused',
      message:
        "A token the public door issued can't manage the door's sign-in. Call with the install's owner token.",
      data: { next: 'boxxy --help', family: 'refused' },
    });

    const facts = await ctx.readFacts();
    const clients = await ctx.door.admin.listClients();

    expect({ facts, clients: clients.map((each) => each.name) }).toStrictEqual({
      facts: [
        {
          sequence: 1,
          type: 'call.refused',
          item: null,
          at: expect.any(String),
          version: '',
          try: false,
          name,
          caller: 'owner',
          target: {},
          reason: 'door token',
        },
      ],
      clients: [expect.any(String)],
    });
  },
);

test('it answers the owner whose bearer token the door never issued', async () => {
  const ctx = await setupTest();
  const listed = await ctx.ownerWithToken('owner-token-4821').auth.client.list({});

  expect(listed).toStrictEqual({ clients: [] });
});

test.each([
  ['auth.passkey.enroll', (client: Client) => client.auth.passkey.enroll({})],
  [
    'auth.client.add',
    (client: Client) =>
      client.auth.client.add({
        name: 'Notes app',
        redirectURIs: ['https://notes.example/callback'],
      }),
  ],
  ['auth.client.list', (client: Client) => client.auth.client.list({})],
  ['auth.client.remove', (client: Client) => client.auth.client.remove({ client: 'cl_1' })],
  ['auth.grant.list', (client: Client) => client.auth.grant.list({})],
  ['auth.grant.remove', (client: Client) => client.auth.grant.remove({ grant: 'gr_1' })],
])(
  'it refuses %s with auth_not_configured when the server has no public door',
  async (_name, call) => {
    const ctx = await setupTest();

    await expect(call(ctx.withoutDoor.owner)).rejects.toMatchObject({
      code: 'auth_not_configured',
      message: 'This server runs without a public door.',
      data: { next: 'boxxy --help', family: 'unavailable' },
    });
  },
);

test('it answers owner_only before auth_not_configured when a lead agent calls a server with no public door', async () => {
  const ctx = await setupTest();

  await expect(ctx.withoutDoor.leadAgent.auth.passkey.enroll({})).rejects.toMatchObject({
    code: 'owner_only',
    message: "Only the owner manages the public door's sign-in.",
    data: { next: 'boxxy --help', family: 'refused' },
  });
});
