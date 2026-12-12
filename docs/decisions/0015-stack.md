# 0015: Adopt the newest shared stack

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

Base the boxxy stack on the newest tools in use across atc, nixie, pepys, noslop and wringer. Give
wringer's choices the most weight. When the repos use different tools, compare the dates of the
commits where developers adopted them. Keep one exact version per dependency in the workspace
catalog.

Serve one API contract as RPC and MCP with oRPC 2 beta on the Elysia 2 release candidate. Generate
the CLI from that contract with `@zgeoff/orpc-cli`.

Run boxxy on Bun. Use TypeScript with tsrs and Kysely with Bun's local SQLite driver. Represent
expected outcomes as TypeScript unions and branch on them with ts-pattern. Use XState only for
attempt transitions. Write server logs as JSON lines to standard error without a logging library.

## Why

The same agents build and review these repos with shared skills. Start with tools they know and use
repo-sync to update boxxy's tools as the other repos update theirs.

Follow [a work item from filing to settlement](../architecture/overview.md).

## Rejected alternatives

| Option | Why not |
| --- | --- |
| Elysia 1.4 | By December 2026, developers had tested MCP alongside Elysia 2 and oRPC 1.16 in pepys. They had evidence from the test for adopting Elysia 2 early. |
| oRPC 1.16 | In November 2026, the owner chose oRPC 2 beta for its built-in MCP integration. With oRPC 1.16, developers would have had to integrate MCP separately. |
| Hand-written CLI with Node.js argument parsing | Developers had to define each command twice. |
| Gunshi | Developers could get every command name and input they needed to generate the CLI from the API contract. |
| Turso with the pepys Kysely dialect | Developers could use Bun's SQLite driver for a local database with write transactions. |
| tsdown for TypeScript declarations | As of December 2026, developers used tsrs for declarations in the newer repos. |
| A result library such as Effect or neverthrow | As of December 2026, developers used TypeScript unions and ts-pattern for expected outcomes across the repos. |
