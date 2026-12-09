# 0003: The deployment lives in git, and a person's actions are facts

Date: 2026-11-04
Updated: 2026-12-09

## Decision

boxxy takes two kinds of input, stored in two places.

- **The deployment** lives in git, in a repo of its own: TypeScript declarations of one owner's
  plug-ins, recipes, flows, item types, sources, limits and pools. A change is a pull request that
  takes the full review gate. The server loads a version only from a reviewed commit, and each item
  records the version it runs on. Before a change merges, a plan shows which items the changed
  flow would move.
- **A person's actions** are facts written through the API: an edit of an item, a retry, a cancel,
  a close and a message, such as a go-ahead. They act at once and need no pull request. A person
  marks an item urgent or deferred by editing a field the deployment's pools read.
- Limits and pools live in the deployment beside the flows. A pool's order is a pure function the
  deployment writes, as [0004](./0004-ordering-is-data-over-named-signals.md) records.

## Rejected alternatives

| Option                                                | Why not                                                                                                                      |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| policy written as facts through the API               | a change to fleet-wide dispatch would skip review and the plan                                                               |
| urgency changed by pull request                       | marking one item urgent or deferred must act at once                                                                         |
| a rules file of data, with plug-in code for the logic | the earlier decision: a pipeline was a list in the rules file, and each branch or loop in one needed new code in the server |
| conditionals and loops in a data file                 | the file turns into an untyped programming language                                                                          |

## Why

A flow is a pure function of an item's history and a version, so every decision must name the
exact declarations that made it. The commit does that, and a pull request makes each change
diffable and reviewed before it reaches dispatch. Typed declarations let a flow branch and loop in
a real language, and the type check refuses wrong wiring before the server loads it. A person's
actions are the owner's direct steering, and they must act without waiting for a review.

## Changes

- 2026-12-08: the rules file and its plug-in code became a deployment of TypeScript declarations.
  A message to an item joined the levers as input through the API.
- 2026-12-09: the expedite, defer and release levers went. Urgency and deferral became item fields
  that a pool reads.
