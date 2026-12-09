---
name: project-testing
description:
  'The test commands and helpers of the boxxy repo, and the testing rules it replaces. Load it
  beside testing before you write or review a test or a benchmark in boxxy.'
metadata:
  kind: rule-set
---

# boxxy testing

## Facts

| Fact          | Where                                                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test commands | the `test`, `test:related` and `bench` scripts in the root [`package.json`](../../../package.json); [`rig.config.ts`](../../../rig.config.ts) adds no lane to `rig`'s own |
| Test utils    | `src/test-utils/` of the package that owns what the helper starts, builds or fakes                                                                                        |

## Departures

- Put a benchmark in `bench/<name>.bench.ts` of its package, even when it measures one module, and
  its logic in `src/test-utils/`. The general rule in the `testing` skill's "Benchmarks" section is
  to put a module benchmark in `src/`, but `rig bench` runs only the files in a `bench/` folder.
