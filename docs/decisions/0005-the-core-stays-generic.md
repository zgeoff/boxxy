# 0005: The core stays generic

Date: 2026-11-04
Updated: 2026-12-08

## Decision

The core is items, steps, runs, attempts, facts and the kit. A need of one kind of work goes into
a plug-in or a deployment, never into a special case in core code. The
[design index](../design/boxxy/README.md) draws the core, and the
[kit design](../design/boxxy/kit.md) defines what a plug-in and a deployment declare.

- The core knows no step by name. Software work, with its pull requests, reviews and merges, is a
  plug-in.
- Core churn is the measure: the share of new needs that changed core code instead of a plug-in or
  a deployment, beside boxxy's own upkeep cost (proposed).
- The item model never learns how dispatch works.

## Rejected alternatives

| Option                                             | Why not                                                                                                                 |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| a special case in core code for each specific need | the core grows with every need, and its upkeep grows with it                                                            |
| phases of software work in the core                | the earlier decision: triage, design, build and review were core types, so each change to the pipeline changed the core |
| a rules file that grows conditionals and loops     | it moves the special cases into an untyped language (see [0003](./0003-rules-in-git-levers-as-facts.md))                |
| dispatch logic inside the item model               | a tracker that takes on orchestration grows one feature at a time; Beads, read from its source, shows how far that goes |

## Why

A generic core keeps the cost of a new need in a plug-in or a deployment, where it can be added,
measured and removed, and keeps the core small enough to stay correct. The older tool that boxxy
replaces spent about 26 to 30 issues a week on its own upkeep, flat over three weeks (measured).
Measuring core churn shows whether boxxy holds to this rule, instead of leaving it to judgement.

## Changes

- 2026-12-08: phases left the core. The core is items, steps, runs, attempts, facts and the kit.
