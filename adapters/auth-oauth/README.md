<div align="center">
  <h1>@boxxy/auth-oauth</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/auth-oauth"><img src="https://img.shields.io/npm/v/@boxxy/auth-oauth" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/system/access-control.md">Documentation</a>
  </p>
</div>

**auth-oauth** opens boxxy's public door: your assistant reaches your MCP tools from anywhere, with
a grant you approved with a passkey.

The OAuth server is [`@zgeoff/mcp-auth`](https://www.npmjs.com/package/@zgeoff/mcp-auth); this
package opens it on boxxy's auth database, with boxxy's scopes and table names.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/auth-oauth) with Bun:

```bash
bun add @boxxy/auth-oauth
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

Use your existing door options and server parts.

```ts
import { createPublicDoor } from '@boxxy/auth-oauth';
import { startServer } from '@boxxy/server';
import type { RunningServer } from '@boxxy/server';

const started = Promise.withResolvers<RunningServer>();
const door = await createPublicDoor({
  ...doorOptions,
  serveMCP: (request, auth) => started.promise.then((server) => server.serveMCP(request, auth)),
});
const server = await startServer({ ...serverParts, middleware: [door.middleware] });
started.resolve(server);
```

## Features

- **[Passkey sign-in](../../docs/architecture/system/access-control.md#caller-identity):** Approve
  or revoke OAuth access for your assistant.
- **[Call scopes](../../docs/architecture/system/access-control.md#read-and-write-scopes):** Require
  a matching scope when OAuth middleware names the caller.
- **[Service clients](../../docs/architecture/system/access-control.md#caller-identity):** Exchange
  a service client's secret for an access token.

## Documentation

Read [decision 0018](../../docs/decisions/0018-public-owner-mcp.md) for the decision behind the
public door.
