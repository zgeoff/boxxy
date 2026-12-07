# 0015: The stack

Date: 2026-11-04
Updated: 2026-12-08

## Decision

boxxy uses the newest stack in use across atc, nixie, pepys, noslop and wringer, with wringer
weighted most, picked by commit date where the repos disagree. The
[tech stack design](../architecture/repo/tech-stack.md) gives where each choice comes from, and the root
catalog pins each version.

- Runtime and language: Bun 1.4.4, and TypeScript 7 with tsrs.
- Lint and format: oxlint with `tsrs-lint` for type-aware lint, and oxfmt, with the shared configs.
- API: oRPC v2 beta on Elysia 2.0 rc, because v2 has the MCP integration. The server serves its
  contract as the oRPC API and as an MCP endpoint.
- CLI: generated from the API contract with `@zgeoff/orpc-cli`
  ([Developing a deployment](../design/boxxy/dev-loop.md)).
- Store: Kysely on `bun:sqlite`.
- Libraries: zod 4, ts-pattern, and xstate for the attempt machine alone. The server writes its
  logs as JSON lines to stderr, with no log library.
- Tests: `bun test`, run through `@zgeoff/rig`.
- Release: release-please, with npm trusted publishing.
- Shared files: repo-sync, like every other repo. The chex checks and the pre-push baseline come from `@zgeoff/chex`, which `lefthook.yml` extends, and `@zgeoff/diet` caps their memory.

## Rejected alternatives

| Option                                           | Why not                                                                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Elysia 1.4                                       | Elysia 2.0 rc runs oRPC 1.16 in pepys, and a pepys spike passed with MCP beside it; the project adopts new major versions early |
| oRPC 1.16                                        | has no MCP integration, and the server serves its contract as MCP too                                                           |
| a hand-written CLI on `node:util` `parseArgs`    | the earlier decision: each command existed once in the contract and again in the CLI                                            |
| gunshi for the CLI                               | the contract already names each command and its inputs                                                                          || Turso with pepys's own Kysely dialect            | boxxy needs one local SQLite file with a write transaction, which `bun:sqlite` gives                                            |
| tsdown for declarations                          | the newer repos emit declarations with tsrs                                                                                     |
| a result library such as Effect or neverthrow    | no repo uses one; expected outcomes are union values branched with ts-pattern                                                   |

## Why

The five repos share one toolchain, and boxxy is built and reviewed by the same agents and shared
skills. Picking the newest choice where they disagree keeps boxxy from starting behind, and
repo-sync keeps it in step with the others afterwards.

## Changes

- 2026-11-19: the API moved to oRPC v2 beta, the CLI to `parseArgs`, and the logs to JSON lines
  with no log library. The chex checks and the pre-push baseline come from `@zgeoff/chex`.
- 2026-12-08: the CLI is generated from the contract with `@zgeoff/orpc-cli`.
