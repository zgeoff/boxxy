<div align="center">
  <h1>@boxxy/auth-token</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/auth-token"><img src="https://img.shields.io/npm/v/@boxxy/auth-token" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/system/access-control.md#caller-identity">Documentation</a>
  </p>
</div>

Name the caller of each call to boxxy's server from the token it sends.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/auth-token) with Bun, at the
version of the server install's other `@boxxy/*` packages:

```bash
bun add @boxxy/auth-token
```

`@boxxy/server/adapters` exports `tokenAuth` too. The package runs on [Bun](https://bun.sh) 1.3 or
newer.

## Usage

```ts
import { startServer } from '@boxxy/server';
import { tokenAuth } from '@boxxy/server/adapters';

const server = await startServer({
  ...parts,
  middleware: [tokenAuth({ tokens: { owner: ownerToken, 'lead-agent': leadAgentToken } })],
});
```

## Features

- A call that sends a listed token as `Authorization: Bearer <token>` gets that token's caller.
- A call with any other token, or none, gets no caller from this middleware, and the server refuses
  it unless a later middleware names one.
- `tokenAuth` throws when two callers share a token.

Read [access control](../../docs/architecture/system/access-control.md#caller-identity) for how the server uses the caller named by this middleware.
