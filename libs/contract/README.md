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

**contract** defines one [oRPC](https://orpc.dev) procedure for each boxxy command, with its inputs,
outputs, effect and declared errors.

The CLI uses the contract to generate commands and runs `build` and `check` locally. The server
exposes the other procedures through RPC and MCP.

## Install

Use Bun to install the package from [npm](https://www.npmjs.com/package/@boxxy/contract).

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

- Use the `contract` router to access any procedure, such as `item.send` or `draft.put`.
- In middleware that matches calls by name, look up a procedure's `effect` and local-only mark in
  `procedures` using its dotted name.
- Look up any declared error's default message, `next` command and family in `declaredErrors`.
- Find each procedure's MCP tool name and description in the metadata that `@orpc/mcp` reads.
- Pass a procedure to `findProcedureMeta` to get its name, effect and local-only mark.
- The `DeclaredError`, `Effect` and `ErrorFamily` types.
