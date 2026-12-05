<div align="center">
  <h1>@boxxy/contract</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/contract"><img src="https://img.shields.io/npm/v/@boxxy/contract" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/overview.md">Documentation</a>
  </p>
</div>

**contract** is the typed boxxy API: the server implements it, and your client calls it.

The server builds its router from the contract, and the CLI builds its typed client from it. The
package does no I/O: it holds only the procedures, their zod schemas and the access table.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/contract) with Bun:

```bash
bun add @boxxy/contract
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import type { BoxxyClient } from '@boxxy/contract';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';

const client = createORPCClient<BoxxyClient>(
  new RPCLink({ origin: 'https://boxxy.example.test', url: '/rpc' }),
);
const ready = await client.item.list({ state: 'ready' });
```

## Features

- `contract`, every procedure of the API, grouped by subject, such as `item`, `plan` and `report`. A
  procedure that is an MCP tool carries its tool name and description.
- `access`, one row for each procedure: who calls it, the actor its fact records, the MCP endpoint
  that lists it, and the CLI command that calls it.

## Documentation

Read [API and auth in v1](../../docs/architecture/interfaces/api-and-auth.md) for the three
listeners, the procedures and the scope of the worker token.
