# 0003: The deployment lives in git, and levers are facts

Date: 2026-11-04
Updated: 2026-12-08

## Decision

boxxy takes two kinds of input, stored in two places.

- **The deployment** lives in git, in a repo of its own: TypeScript declarations of one owner's
  plug-ins, recipes, flows, kinds, sources, limits and pools. A change is a pull request that takes
  the full review gate. The server loads a version only from a reviewed commit, and each item
  records the version it runs on. Before a change merges, a plan shows which items the changed
  flow would move. The [kit design](../design/boxxy/kit.md) defines the declarations, and
  [Developing a deployment](../design/boxxy/dev-loop.md) describes the plan.
- **Levers** are facts written through the API: expedite, defer, retry and release. They act at
  once and need no pull request.
- Limits and pools stay data inside the deployment: lists, with no code.

## Rejected alternatives

| Option                                                | Why not                                                                                                                      |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| policy written as facts through the API               | a change to fleet-wide dispatch would skip review and the plan                                                               |
| levers changed by pull request                        | an expedite or a defer must act at once                                                                                      |
| a rules file of data, with plug-in code for the logic | the earlier decision: a pipeline was a list in the rules file, and each branch or loop in one needed new code in the server |
| conditionals and loops in a data file                 | the file turns into an untyped programming language                                                                          |

## Why

A flow is a pure function of an item's history and a version, so every decision must name the
exact declarations that made it. The commit does that, and a pull request makes each change
diffable and reviewed before it reaches dispatch. Typed declarations let a flow branch and loop in
a real language, and the type check refuses wrong wiring before the server loads it. Levers are the
owner's direct steering, and a steer that waits for a review is no steer.

## Changes

- 2026-12-03: a rules folder with no `.git` loads with no check, as the server has done since
  2026-11-12.
- 2026-12-08: the rules file and its plug-in code became a deployment of TypeScript declarations.
