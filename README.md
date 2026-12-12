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

**boxxy** runs work through steps you define in a deployment. Choose your server's plug-ins and
configure the workers that boxxy uses to run each step. Boxxy records how each attempt ends and any
usage the worker reports.

The rebuild centers on a small core with no logic specific to software work. Start the server with
`startServer` from [`@boxxy/server`](./apps/server/README.md). Run `boxxy` from
[`@boxxy/cli`](./apps/cli/README.md) to build and check deployments and call the server.

## Documentation

Find the 22 packages configured for publication in the
[release configuration](./release-please-config.json). Read the
[workspace layout](./docs/decisions/0016-layout.md#decision) for the package roles. From the repo
root, run `bun install` with the [pinned Bun version](./.bun-version). Run `bun run typecheck`,
`bun run lint`, `bun run test`, and `bun run check:docs`. Read the
[rebuild design](./docs/design/boxxy/README.md) and the [decision records](./docs/decisions/).
Follow [AGENTS.md](./AGENTS.md) for the repo's checks and working rules.
