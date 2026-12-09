<div align="center">
  <h1>boxxy</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/content-hash"><img src="https://img.shields.io/npm/v/@boxxy/content-hash" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="./docs/design/boxxy/README.md">Design docs</a>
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
[design](./docs/design/boxxy/README.md) describes the rebuild. Until the rebuild lands, boxxy runs
nothing: `main` holds the four packages the rebuild keeps, and no server or CLI.

## Documentation

boxxy is 4 packages in one Bun workspace. Find what each one does in the
[layout](./docs/architecture/repo/layout.md). Read the [design](./docs/design/boxxy/README.md) for
the rebuild, [docs/decisions/](./docs/decisions/) for the decisions, and [AGENTS.md](./AGENTS.md)
for the checks and the rules for working in this repo.
