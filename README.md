<div align="center">
  <h1>boxxy</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/content-hash"><img src="https://img.shields.io/npm/v/@boxxy/content-hash" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="./docs/README.md">Documentation</a>
  </p>
</div>

**boxxy** orchestrates my coding agents ^_^

It ties my whole ecosystem together:

- [atc](https://github.com/zgeoff/atc) wrangles the agent sessions.
- [impz](https://github.com/zgeoff/impz) gives each session a machine of its own.
- [noslop](https://github.com/zgeoff/noslop) reviews what the agents write.
- [wringer](https://github.com/zgeoff/wringer) checks that it works.
- [pepys](https://github.com/zgeoff/pepys) keeps the receipts.

boxxy is being rebuilt around a small core that knows nothing about software work. The
[design](./docs/design/boxxy/README.md) describes the rebuild. Start the server with `startServer`
from [`@boxxy/server`](./apps/server/README.md). Run `boxxy` from
[`@boxxy/cli`](./apps/cli/README.md) to build and check deployments and call the server.

## Documentation

Find the 22 packages configured for publication in the
[release configuration](./release-please-config.json). Read the
[workspace layout](./docs/decisions/0016-layout.md#decision) for the package roles. From the repo
root, run `bun install` with the [pinned Bun version](./.bun-version). Run `bun run typecheck`,
`bun run lint`, `bun run test`, and `bun run check:docs`. Read the
[design](./docs/design/boxxy/README.md) for the rebuild, [docs/decisions/](./docs/decisions/) for
the decisions, and [AGENTS.md](./AGENTS.md) for the checks and the rules for working in this repo.
