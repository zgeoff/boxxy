# Layout

boxxy is one Bun workspace, split so the domain never does I/O. Modules hold the domain. A module
that needs an outside system declares a port, an interface for that system, and an adapter
implements the port for one system. Apps build the adapters and hand them to the modules. Libs hold
the shared types, schemas and pure helpers, and do no I/O either. A deployed package, under
`packages/`, is one that another repo's deployment imports. A deployment also installs the
`@boxxy/cli` app, from `apps/cli`, to run the `boxxy` command, and imports nothing from it. A
plug-in, under `plugins/`, connects boxxy to one outside system or runs one kind of work, and an
example, under `examples/`, is a deployment that the repo's own tests drive. Lint,
`turbo boundaries` and `check:test-layout` enforce most of the rules below, and a reviewer checks
each rule with no check beside it. Read this doc before you add a package, a dependency or a file
whose home isn't obvious.

[Decision 0016](../../decisions/0016-layout.md) records why the repo is split this way.
[Tech stack](./tech-stack.md) covers the libraries and the repo's setup files. The packages below
are the ones on `main`. Find the packages the rebuild adds in the
[boxxy design](../../design/boxxy/README.md).

## Workspace

```text
boxxy/
├── apps/                  build the adapters and pass them to the modules
│   ├── cli/               the `boxxy` command, generated from the contract
│   └── server/            the server as a library, which an owner's server install starts
├── modules/               the domain; no I/O, no adapter imports
│   ├── dispatch/          claims wanted runs, runs their attempts, and stores evaluations
│   └── versions/          builds a deployment into a version, and loads it in an evaluator
├── adapters/              one package per port on an outside system, named <port>-<system>
│   ├── auth-oauth/        the public listener's OAuth server, its auth database and its middleware
│   ├── auth-token/        middleware that names a caller from a token the server install lists
│   ├── bundler-bun/       bundles a deployment's source files with Bun
│   ├── evaluator-subprocess/  runs each version's evaluator in a child process
│   ├── git-subprocess/    runs git in a subprocess
│   └── store-sqlite/      the store, in one SQLite file
├── libs/                  shared types, schemas and pure helpers; no I/O
│   ├── content-hash/      the content hash type and its hashes
│   ├── contract/          the API's oRPC contract, which the CLI is generated from
│   ├── engine/            evaluates a flow over an item's history
│   ├── kit/               the declarations a deployment and a plug-in are written with
│   ├── model/             the fact types and their schemas, and the types packages share
│   └── prompt-template/   the launch prompt's placeholders, load check and render
├── packages/              deployed packages, which another repo's deployment installs
│   └── testing/           drives a deployment's flows through the engine with history fixtures
├── plugins/               plug-ins, each for one outside system or one kind of work
│   ├── github/            merges a pull request at the heads a flow approved, through a GitHub App
│   ├── reporter-jsonl/    the built-in reporter, which appends each delivery to a JSON-lines file
│   ├── sink-jsonl/        the built-in fact sink, which appends each fact to a JSON-lines file
│   ├── worker-agent-sdk/  the agent worker, which runs each attempt through the Claude Agent SDK
│   └── worker-process/    the process worker, which runs a tool's command in a fresh worktree
├── examples/              deployments that the repo's tests drive
│   └── deployment/        an unpublished deployment of invented writing steps
├── docs/
└── scripts/               repo tooling; may do I/O
    └── verify/            `bun verify`: its registry, and the local server that runs the example
```

`scripts/` is no package, so the [layout checks](#dependency-rules) don't reach it. The local server
in `scripts/verify/` imports the server app and the plug-ins it installs by relative path, because
no package may import both an app and a plug-in.

Name each package for its folder, under `@boxxy/`: `libs/content-hash` is `@boxxy/content-hash`. Add
a package in the same pull request as the first code that needs it. Put a type that two or more
packages share in a lib, so two modules that share a type both import the lib and neither imports
the other.

## Dependency rules

```mermaid
flowchart LR
  app --> module
  app --> adapter
  app --> lib
  app --> deployed[deployed package]
  module --> module
  module --> lib
  adapter --> module
  adapter --> lib
  deployed --> lib
  lib --> lib
  plugin --> lib
  plugin --> plugin
  example --> lib
  example --> plugin
  example --> deployed
```

`turbo boundaries` fails any dependency the diagram doesn't show, so an adapter never depends on
another adapter, and only an app depends on an adapter. An import-zones edge in `.oxlintrc.json`
fails the same imports of a plug-in in lint.

- **A module never imports an adapter.** It takes each outside system through a port in a lib that
  the app fills, so a module runs on plain values: a test runs it without a store or a network, and
  a replay can rerun it on recorded inputs.
- **A deployed package depends on libs only,** so it pulls as little of boxxy as possible into the
  other repo's deployment; a module would drag the domain in. When it needs an adapter's work, it
  takes a port, as a module does. An import-zones entry fails any import of a deployed package from
  a module or lib. A lib it depends on gets installed with it, so list that lib's test-only
  libraries in the lib's own `devDependencies`.
- **A plug-in imports only libs and other plug-ins,** such as the entries of the worker plug-in it
  builds on. Only another plug-in or an example imports a plug-in.
- **An example imports what a deployment in another repo imports:** libs, plug-ins and deployed
  packages. A package never imports an example, and neither does another example.
- **An app never depends on another app.**
- **`scripts/` is not a package,** so the import rules leave it alone and a script may do I/O.
  `turbo boundaries` refuses a root dependency on a module, so in a script that needs a module,
  import its source by relative path.

## Import pins

Each outside system has one adapter, deployed package or plug-in that talks to it, apart from the
exceptions below. The `zgeoff/import-zones` rule in `.oxlintrc.json` pins that system's client
library to that package. A library the domain needs for one job is pinned to the one package whose
job needs it:

- `@zgeoff/mcp-auth`, the OAuth server, to the auth adapter;
- `bun:sqlite`, `kysely` and `@zgeoff/kysely-bun-sqlite` to the auth adapter, which opens its own
  auth database, and to the store adapter, which opens the store;
- Liquid to the prompt-template lib, which parses and renders a launch prompt;
- `@anthropic-ai/claude-agent-sdk` to the SDK worker plug-in, which runs each agent session;
- `@orpc/contract` to the contract lib, which defines the API. Every other package in the repo
  imports the contract from `@boxxy/contract`;
- `@orpc/server` to the apps, because only an app serves the API: the server, and the CLI's stand-in
  server in its tests;
- `@modelcontextprotocol/server`, the MCP server, to the server app, which serves the contract's
  tools for the public door;
- `@wringer/core` and `@wringer/gunshi` to no package, because only `bun verify` in
  `scripts/verify/` uses them.

The auth adapter lists `elysia` as a dependency because the Elysia adapter of `@zgeoff/mcp-auth`
needs it as a peer.

The rule has these other entries:

- **`network`** lets only an adapter or a deployed package use the global `fetch`. An app reads
  `fetch` only in `src/main.ts` or a `src/start-*.ts` file, and passes it in as an argument. A
  plug-in that calls an outside system calls the `fetch` that the server install passes in its
  configuration.
- **`domain-io`** fails an import of `node:fs`, `node:child_process`, `node:net`, `node:http` or
  `node:https` in a module or lib, and oxlint's `no-restricted-globals` fails any use of `Date`,
  `process` or `Bun` there. Time and settings come in as arguments, so a test or a replay sets them.
  The `zgeoff/no-domain-io` rule fails the same I/O, and `zgeoff/no-unported-call` fails `fetch`,
  `Date.now()`, `new Date()` and `Bun.spawn` in an app, outside `src/main.ts` and `src/start-*.ts`.
  In an app, reach those through a port that an adapter implements.
- **`unresolved`** fails a deep import, such as `@boxxy/content-hash/src/content-hash.ts`. Import
  another package only through an entry in its `exports`, such as `.` or `./test-utils/*`.

## Inside a package

These rules of `@zgeoff/oxlint-config` shape a package's `src/`:

- **A file is named for its main export,** in kebab case. `index.ts`, `types.ts` and `constants.ts`
  are exempt.
- **The root of `src/` holds at most 8 loose source files,** not counting `index.ts`, `types.ts`,
  `constants.ts`, tests and the package's entry points. When a package outgrows that, move its files
  into one folder per thing it does, such as `auth/` and `service-tokens/` in the auth adapter.
- **Code two feature folders share lives in `src/utils/`,** which imports no feature folder, not
  even for types.

To place a new file:

- **Code** goes at the root of `src/` or in the feature folder of its subject. `src/index.ts` only
  re-exports. A folder's types go in its own `types.ts`, and its fixed values in its own
  `constants.ts`.
- **A migration** gets its own file in the `src/migrations/` folder of the adapter whose database it
  changes: `adapters/auth-oauth` for the auth database, `adapters/store-sqlite` for the store.

Tests follow the layout `bun run check:test-layout` enforces. A package's test helpers live in its
`src/test-utils/`, exported as `./test-utils/*`, and production code never imports one. A helper
several packages use lives in the package that owns what it fakes or builds, and the others take
that package as a `workspace:*` dev dependency. An end-to-end test lives flat in the `e2e/` folder
of the package whose program it runs, and a benchmark or eval suite in the `bench/` or `evals/`
folder of the package it measures. Every other test is a unit test beside its file, as
`<file>.test.ts`. The repo root holds no `test-utils/` or `e2e/` folder.

## Where a helper goes

Put a helper in the first place that fits:

1. Used by one file: below its caller, in that file.
2. Used by two or more files in one package: its own file in that package, in the feature folder
   that uses it, or in `src/utils/` when two feature folders do.
3. Used by two or more packages and specific to boxxy: a lib named for what it does.
4. Generic: `@zgeoff/std`, added upstream.
