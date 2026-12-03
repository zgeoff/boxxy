# 0003: Rules live in git, and levers are facts

Date: 2026-11-04
Updated: 2026-12-03

## Decision

boxxy takes two kinds of input, stored in two places. The [rules design](../design/boxxy/rules.md)
lists each kind.

- **Policy** lives in git, in a config repo: pools, pipelines, gates, experiments and plug-in code.
  The rules version hashes the commit, the files the loader read, and a pin of each concept's
  source code. A change is a PR that takes the full review gate, and a CI
  job replays the last few weeks under the new rules and posts what would have changed. From a git
  checkout, boxxy loads a version only from a merged commit. A rules folder with no `.git` loads
  with no check, and its version records the commit as `folder`, so deploy one only from the
  reviewed rules branch.
- **Levers** are facts written through the command API: expedite, rank, defer, pool holds and
  overrides. They act at once and need no PR.
- A rule that needs conditionals or loops becomes a typed plug-in, so the rules file never grows
  into a programming language.

## Rejected alternatives

| Option                                          | Why not                                                                                               |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| policy written as facts through the command API | a change to fleet-wide dispatch would skip review and the replay check                                |
| levers changed by PR                            | an expedite or a defer must act at once                                                               |
| conditionals and loops in the rules file        | the rules file turns into an untyped programming language                                             |
| a rules version that names only the config      | replay needs the exact plug-in code, so a version pins each plug-in by name, version and content hash |
| refuse a rules folder with no `.git` | a deployment that ships the reviewed rules branch as a plain folder could not load its rules |

## Why

`decide(state at T, rules version V)` is a pure function, so every decision must name the exact
rules that made it. The commit and the concept pins do that, and a PR makes each policy change diffable and
reviewed before it reaches dispatch. Levers are the owner's direct steering, and a steer that waits
for a review is no steer.

## Changes

- 2026-12-03: a rules folder with no `.git` loads with no check, as the server has done since 2026-11-12.
