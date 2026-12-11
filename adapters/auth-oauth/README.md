<div align="center">
  <h1>@boxxy/auth-oauth</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/auth-oauth"><img src="https://img.shields.io/npm/v/@boxxy/auth-oauth" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/design/boxxy/README.md">Documentation</a>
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

```ts
import { createPublicDoor } from '@boxxy/auth-oauth';

const door = await createPublicDoor({
  publicURL: 'https://boxxy.example.test',
  hostname: '127.0.0.1',
  dbPath: '/var/lib/boxxy/boxxy-auth.db',
  trustForwardedFrom: [],
  readPeer: () => '127.0.0.1',
  writeSecurityLine: (line) => process.stderr.write(`${line}\n`),
  onSweepError: (error) => console.warn(error),
  serveMCP,
});
```

## Features

- `createPublicDoor(options)` opens and migrates the auth database and returns the door:
  `answerRequest` for each request, `addLocalPort` for the loopback address, `admin` for the owner's
  commands, `middleware` and `verifyToken` for the chain, `auth` for the test helpers, and `stop`.
- `middleware` names the caller of a server call whose token the door issued, and refuses a `write`
  call made with a token that holds only `read`. For middleware of your own, `verifyToken(token)`
  answers whether the owner's passkey sign-in or a service client holds a token the door issued.
- The door serves MCP at `/mcp` and at `/`, the OAuth routes, the two `.well-known` documents and
  the sign-in pages, and answers 404 on any other path. It checks the `Host` and `Origin` headers,
  verifies each bearer token, and passes the verified token to the app's `serveMCP` callback. To
  give it boxxy's tools, read [the server's MCP tools](../../docs/architecture/server.md#mcp-tools).
- It writes each sign-in outcome and each refused token to `writeSecurityLine` as a JSON line.
- `admin` enrolls a passkey, adds and removes clients, and lists and revokes grants.
- With `serviceTokens`, the door signs in the service clients of a service-token file with the
  `client_credentials` grant. It reads the file again on SIGHUP, and passes each outcome to
  `onReload`: the clients replaced, or the old clients kept with the reason.
- `mintServiceSecret()` draws a service client's secret and its digest, for the file.
- `./test-utils/authorize-test-client` signs a client in through `door.auth` with a stub passkey,
  for tests.

## Documentation

Read [decision 0018](../../docs/decisions/0018-public-owner-mcp.md) for the decision behind the
public door.
