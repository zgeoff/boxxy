<div align="center">
  <h1>@boxxy/contract</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/contract"><img src="https://img.shields.io/npm/v/@boxxy/contract" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/contract** defines one [oRPC](https://orpc.dev) procedure for each boxxy command, with its
inputs, outputs, effect and declared errors.

## Install

Use Bun 1.5 or newer.

```bash
bun add @boxxy/contract @orpc/client @orpc/contract
```

## Usage

```ts
import { contract, declaredErrors, findProcedureMeta, procedures } from '@boxxy/contract';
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
console.log(findProcedureMeta(contract.item.file), declaredErrors.fields_refused);
```

## Features

- **[Calls](../../docs/architecture/overview.md#from-a-request-to-a-claim):** Use `contract` to call
  boxxy procedures.
- **[Access checks](../../docs/architecture/system/access-control.md#read-and-write-scopes):** Read
  procedure metadata and declared errors for callers.
- **[Watching items](../../docs/architecture/work/flow-replay.md#watching-the-items-that-await-a-message):**
  Iterate `item.watch` to see each live item start and stop waiting on a message.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
