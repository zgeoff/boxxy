<div align="center">
  <h1>@boxxy/contract</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/contract"><img src="https://img.shields.io/npm/v/@boxxy/contract" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/overview.md#from-a-request-to-a-claim">Documentation</a>
  </p>
</div>

**contract** is the [oRPC](https://orpc.dev) contract of boxxy's API: one procedure per command,
each with its effect and the errors it declares.

The boxxy server serves the contract, and the boxxy CLI and MCP tools are generated from it, so
every caller gets the same inputs, outputs and errors.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/contract) with Bun:

```bash
bun add @boxxy/contract
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { contract, procedures } from '@boxxy/contract';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';

const client: ContractRouterClient<typeof contract> = createORPCClient(
  new RPCLink({ url: 'https://boxxy.example/rpc', headers: { authorization: 'Bearer <token>' } }),
);

const filed = await client.item.file({
  type: 'idea',
  key: 'idea/login-loop',
  title: 'Login loops on refresh',
  fields: {},
});

console.log(filed.item, procedures['item.file'].effect);
```

## Features

- `contract`, the router of every procedure, such as `item.send` and `draft.put`.
- `procedures`, each procedure's `effect` and local-only mark by its dotted name, for middleware
  that matches on a call's name.
- `declaredErrors`, every declared error with its default message, `next` command and family.
- Each procedure's MCP tool name and description, in the metadata that `@orpc/mcp` reads.
- `findProcedureMeta`, which reads a procedure's name, effect and local-only mark off the procedure.
- The `DeclaredError`, `Effect` and `ErrorFamily` types.
