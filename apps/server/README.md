<div align="center">
  <h1>@boxxy/server</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/server"><img src="https://img.shields.io/npm/v/@boxxy/server" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/server.md">Documentation</a>
  </p>
</div>

Start boxxy's server from a server install, with the store, the middleware and the plug-ins the
install picks.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/server) with Bun, at the version
of the install's other `@boxxy/*` packages:

```bash
bun add @boxxy/server
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { startServer } from '@boxxy/server';
import { createBunBundler, openSQLiteStore, tokenAuth } from '@boxxy/server/adapters';

const server = await startServer({
  config: { hostname: '127.0.0.1', port: 7410 },
  store: await openSQLiteStore('/var/lib/boxxy/boxxy.db'),
  bundler: createBunBundler({ plugins: new Map() }),
  middleware: [tokenAuth({ tokens: { owner: ownerToken } })],
  plugins: [],
});
```

## Features

- `startServer` serves the contract's calls under `/rpc`, behind the install's middleware, and
  refuses every call that no middleware names a caller for.
- `server.serveMCP` serves the same calls as MCP tools, for the public door of `@boxxy/auth-oauth`,
  and each tool call runs through the same middleware.
- The server writes one `call.refused` fact to the record for each refused call.
- `versions.put` checks a deployment commit and makes it live, or answers its faults.
- The server files items, refreshes them, claims their runs and moves each attempt through the
  worker the plug-ins host, functions included.
- The outbox's sender sends the record to every sink and each report to its reporter.

Read [the server](../../docs/architecture/server.md) for the middleware's rules and what the server
records for a refusal. To give the public door its MCP tools, read
[the server's MCP tools](../../docs/architecture/server.md#mcp-tools).
