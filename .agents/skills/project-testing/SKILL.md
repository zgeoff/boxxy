---
name: project-testing
description:
  'The test commands, helpers and stand-ins of the boxxy repo, and the testing rules it replaces.
  Load it beside testing before you write or review a test or a benchmark in boxxy.'
metadata:
  kind: rule-set
---

# boxxy testing

## Facts

| Fact          | Where                                                                                                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Test commands | the `test`, `test:related`, `test:heavy` and `bench` scripts in the root [`package.json`](../../../package.json); [`rig.config.ts`](../../../rig.config.ts) adds the `heavy` lane to `rig`'s own |
| Test utils    | `src/test-utils/` of the package that owns what the helper starts, builds or fakes                                                                                                               |

## Departures

- Put a benchmark in `bench/<name>.bench.ts` of its package, even when it measures one module, and
  its logic in `src/test-utils/`. The general rule in the `testing` skill's "Benchmarks" section is
  to put a module benchmark in `src/`, but `rig bench` runs only the files in a `bench/` folder.

- When a CLI test file needs more than one wiring of the real server, give its one `setupTest()` a
  member for each extra wiring, such as `mergeAtHead`. In a test of that wiring, write
  `const setup = await setupTest();` and then `const ctx = setup.mergeAtHead;`. Elsewhere you bind
  the result to `ctx` directly, as in the `testing` skill's setupTest section. In boxxy each CLI
  module has one test file, where two wirings would collide on names such as `run`.

## Stand-ins

- Look in `src/test-utils/` of `@boxxy/dispatch` first. It holds the memory store, the claim store
  contract, a fake of each port that the core calls, and `createTestDispatch`, which wires them to
  the example rules. Search there for `create-fake-` and `build-mock-` before you write a new one.
- Test a new store against the claim store contract, as the SQLite store's own test does, so the
  memory store and the real store stay in step.
- Give a test that bundles or compiles the whole CLI, or starts the whole server with the CLI on it
  and so grows its process by more than the 100 MiB that `bun run test` allows each test, the
  `.heavy` suffix, such as `release-cli-assets.heavy.test.ts`, and run it with
  `bun run test:heavy <file>`. The `heavy` lane sets its own test memory limit in
  [`rig.config.ts`](../../../rig.config.ts). Never raise the limit of `bun run test` for such a
  test.
- Test the CLI against the real server with `createTestCLI` from `apps/cli/src/test-utils/`, in a
  unit test beside the CLI module the test drives. `createTestCLI` runs both apps in the test
  process. `bun run test` runs such a test along with every other test outside `e2e/`, `evals/`,
  `bench/` and the `.heavy` suffix.
- Import the server only from a CLI test or a CLI test util, and only through
  `@boxxy/server/test-utils/*`, such as `make-broker-send`. Lint fails any other import of the
  server from the CLI, under the
  [layout's dependency rules](../../../docs/architecture/repo/layout.md#dependency-rules).
