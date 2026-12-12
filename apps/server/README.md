<div align="center">
  <h1>@boxxy/server</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/server"><img src="https://img.shields.io/npm/v/@boxxy/server" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/server** runs boxxy with the store, middleware and plug-ins you supply.

## Install

Use Bun 1.3 or newer.

```bash
bun add @boxxy/server
```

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

- **[Calls](../../docs/architecture/system/access-control.md)**. Use the same middleware for RPC and
  MCP calls.
- **[Work](../../docs/architecture/overview.md#from-a-request-to-a-claim)**. File items and dispatch
  their runs to installed workers.
- **[Delivery](../../docs/architecture/records/facts-and-delivery.md)**. Send facts to sinks and
  reports to reporters.

## Configuration

Set the listener and draft policy in the [server configuration](./src/types.ts).

## Documentation

Read the [boxxy documentation](../../docs/README.md).
