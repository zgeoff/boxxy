<div align="center">
  <h1>@boxxy/auth-token</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/auth-token"><img src="https://img.shields.io/npm/v/@boxxy/auth-token" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/auth-token** names a caller from a configured bearer token.

## Install

Use Bun 1.3 or newer.

```bash
bun add @boxxy/auth-token @boxxy/server
```

## Usage

```ts
import { tokenAuth } from '@boxxy/auth-token';
import { startServer } from '@boxxy/server';

const server = await startServer({
  ...parts,
  middleware: [tokenAuth({ tokens: { owner: ownerToken, 'lead-agent': leadAgentToken } })],
});
```

## Features

- **[Caller identity](../../docs/architecture/system/access-control.md#caller-identity):** If the
  call has no caller yet, the middleware identifies the caller from a listed bearer token.
- **[Distinct tokens](../../docs/architecture/system/access-control.md#caller-identity):**
  `tokenAuth` throws when two callers share a token.

## Configuration

Map caller names to tokens in the [token options](./src/token-auth.ts).

## Documentation

Read the [boxxy documentation](../../docs/README.md).
