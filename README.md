<div align="center">
  <h1>boxxy</h1>

  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="./docs/README.md">Documentation</a>
  </p>
</div>

**boxxy** gives your agents their next job and keeps the receipts ^_^

Say you want one agent to write a draft and another to tear it to bits. You write the handoff in
TypeScript, including how many rewrites you're willing to pay for. boxxy queues the work, runs each
step and records the costs your agents report.

Have a look at the [writing example](./examples/deployment/README.md), or see how I put my coding
agents to work in [hq](https://github.com/zgeoff/hq).

## Packages

- [kit](./libs/kit/README.md) is where you write your flows.
- [testing](./packages/testing/README.md) lets you try them without a server.
- [cli](./apps/cli/README.md) checks your deployment and talks to the server.
- [server](./apps/server/README.md) runs your deployment with the plug-ins you pick.

<details>
<summary>Workers, plug-ins and the bits under the hood</summary>

- [worker-agent-sdk](./plugins/worker-agent-sdk/README.md) runs agents.
- [worker-process](./plugins/worker-process/README.md) runs commands.
- [github](./plugins/github/README.md) merges pull requests.
- [reporter-jsonl](./plugins/reporter-jsonl/README.md) writes reports to a file.
- [sink-jsonl](./plugins/sink-jsonl/README.md) writes facts to a file.
- [auth-oauth](./adapters/auth-oauth/README.md) handles OAuth.
- [auth-token](./adapters/auth-token/README.md) identifies callers by token.
- [bundler-bun](./adapters/bundler-bun/README.md) bundles deployments.
- [evaluator-subprocess](./adapters/evaluator-subprocess/README.md) runs the evaluator in a child
  process.
- [git-subprocess](./adapters/git-subprocess/README.md) runs git.
- [versions](./modules/versions/README.md) checks and loads deployments.
- [engine](./libs/engine/README.md) replays flows.
- [dispatch](./modules/dispatch/README.md) picks the next run.
- [store-sqlite](./adapters/store-sqlite/README.md) keeps the history in SQLite.
- [contract](./libs/contract/README.md) defines the API.
- [model](./libs/model/README.md) defines the types we share across packages.
- [prompt-template](./libs/prompt-template/README.md) renders prompts.
- [content-hash](./libs/content-hash/README.md) hashes files and JSON values.

</details>

## Quick start

```bash
bun install
bun test examples/deployment
```

## Checks

Run `bun run typecheck`, `bun run lint`, `bun run test` and `bun run check:docs` locally. CI also
checks formatting, dependencies, unused code and types during lint.

## Layout

- Start in `apps/` for the CLI and server, or `examples/` for a working deployment.
- Find the scheduling and deployment logic in `modules/` and shared code in `libs/`.
- Look in `adapters/` and `plugins/` for integrations and `packages/` for deployment testing.
- Find the docs in `docs/`, CI in `.github/` and repo tools in `scripts/`.
- Find agent instructions in `.agents/`, `.claude/` and `.codex/`.

## Documentation

Read the [docs](./docs/README.md) to see how boxxy runs work. If you're contributing, start with
[AGENTS.md](./AGENTS.md).
