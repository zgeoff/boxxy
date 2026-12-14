<div align="center">
  <h1>@boxxy/auth-oauth</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/auth-oauth"><img src="https://img.shields.io/npm/v/@boxxy/auth-oauth" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/auth-oauth** handles OAuth so your assistant can reach your boxxy MCP tools from anywhere
using a grant you approved with a passkey.

## Install

Use Bun 1.3 or newer.

```bash
bun add @boxxy/auth-oauth @boxxy/auth-token @boxxy/server
```

## Usage

Pass your existing OAuth options to `createPublicDoor` and your server parts to `startServer`. Pass
the door as `authDoor`, so the owner can run `boxxy auth enroll` and the other
[`boxxy auth` commands](../../docs/architecture/system/access-control.md#caller-identity). Put a
`tokenAuth` entry that names the owner before `door.middleware`: no passkey exists yet to sign the
owner in, so the owner's token is what lets the first `boxxy auth enroll` run. The server refuses
the `boxxy auth` commands to a token the door issued, so the owner always runs them with that token.

```ts
import { createPublicDoor } from '@boxxy/auth-oauth';
import { tokenAuth } from '@boxxy/auth-token';
import { startServer } from '@boxxy/server';
import type { RunningServer } from '@boxxy/server';

const started = Promise.withResolvers<RunningServer>();
const door = await createPublicDoor({
  ...doorOptions,
  serveMCP: (request, auth) => started.promise.then((server) => server.serveMCP(request, auth)),
});
const server = await startServer({
  ...serverParts,
  authDoor: door,
  middleware: [tokenAuth({ tokens: { owner: ownerToken } }), door.middleware],
});
started.resolve(server);
Bun.serve({ hostname: doorOptions.hostname, port: 7411, fetch: door.answerRequest });
```

## Features

- **[Passkey sign-in](../../docs/architecture/system/access-control.md#caller-identity):** Approve
  or revoke OAuth access for your assistant.
- **[Call scopes](../../docs/architecture/system/access-control.md#read-and-write-scopes):** Require
  a matching scope when OAuth middleware identifies the caller.
- **[Service clients](../../docs/architecture/system/access-control.md#caller-identity):** Exchange
  a service client's secret for an access token.

## Configuration

Set the public URL, listener address and optional service clients in the
[door options](./src/http/create-public-door.ts).

## Documentation

Read the [boxxy documentation](../../docs/README.md).
