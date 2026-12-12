<div align="center">
  <h1>@boxxy/cli</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/cli"><img src="https://img.shields.io/npm/v/@boxxy/cli" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/cli** builds and checks a deployment locally and calls the server for drafts, tries and
items.

## Install

Use Bun 1.3 or newer and Git.

```bash
bun add --dev @boxxy/cli
```

## Usage

Run `boxxy build` and `boxxy check` from the deployment's root. Both commands run without a server.

```console
$ boxxy check
{"version":"3f9c…","faults":[],"bindings":[]}
```

Before you run a command that calls the server, set `BOXXY_URL` to the server's origin and
`BOXXY_TOKEN` to your caller token.

```bash
export BOXXY_URL=https://boxxy.example
export BOXXY_TOKEN='<caller_token>'
boxxy item list
```

## Features

- **[Local checks](../../docs/architecture/deployment/versions.md#admission-and-live-contracts)**.
  Check a deployment before sending it to the server.
- **[Refusals](../../docs/architecture/overview.md#from-a-request-to-a-claim)**. When available,
  `next` suggests a command.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
