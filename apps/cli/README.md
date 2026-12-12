<div align="center">
  <h1>@boxxy/cli</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/cli"><img src="https://img.shields.io/npm/v/@boxxy/cli" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/overview.md#from-a-request-to-a-claim">Documentation</a>
  </p>
</div>

Build and check a boxxy deployment in its own repo. Use a boxxy server for drafts, tries and items.
Each command corresponds to one procedure in boxxy's API contract.

## Install

Use Bun to install the package from [npm](https://www.npmjs.com/package/@boxxy/cli) as a dev
dependency of the deployment. Match the version of the deployment's other `@boxxy/*` packages.

```bash
bun add --dev @boxxy/cli
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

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

- The CLI prints JSON Lines to stdout for `boxxy try get` and one JSON line for other results. Use
  `--human` for readable text.
- The CLI prints a refusal to stderr as `{ "error": { "code", "message", "next", "family" } }`.
  You can run the command in `next` as written.
- When the bundle builds and loads, `boxxy check` reports declaration faults. Otherwise, the command
  reports the failure. The command exits with code 1 if it reports any fault.
