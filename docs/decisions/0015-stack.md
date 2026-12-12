# 0015: Adopt the newest shared stack

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

Use the newest tools from atc, nixie, pepys, noslop and wringer. Favor wringer's choices. When tools
differ, compare the dates of the commits that added them. Pin one exact version per dependency in
the workspace catalog.

Use oRPC 2 beta and the Elysia 2 release candidate. Share one contract across RPC, MCP and the CLI.
Generate the CLI with `@zgeoff/orpc-cli`.

Use Bun, TypeScript with tsrs, and Kysely with Bun's SQLite driver. Use TypeScript unions and
ts-pattern for expected outcomes. Use XState only for attempt transitions. Write JSON Lines to
stderr without a logging library.

Use oxlint with `tsrs-lint` and oxfmt with shared configs. Run `bun test` through `@zgeoff/rig`.
Release with release-please and npm trusted publishing.

## Why

The same agents build and review these repos with shared skills. Keep boxxy on familiar tools with
repo-sync.

## Rejected alternatives

| Option | Why not |
| --- | --- |
| Elysia 1.4 | MCP tests with Elysia 2 and oRPC 1.16 in pepys supported early adoption (December 2026). |
| oRPC 1.16 | MCP required separate integration. oRPC 2 beta included MCP (November 2026). |
| Hand-written CLI with Node.js argument parsing | Each command needed two definitions. |
| Gunshi | Developers could get every command name and input from the contract. |
| Turso with the pepys Kysely dialect | Bun's SQLite driver supported local write transactions. |
| tsdown for TypeScript declarations | Newer repos used tsrs (December 2026). |
| A result library such as Effect or neverthrow | The repos used TypeScript unions and ts-pattern for expected outcomes (December 2026). |
