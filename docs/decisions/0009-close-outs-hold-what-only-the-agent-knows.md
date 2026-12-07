# 0009: A step's typed outcome holds what only the agent knows

Date: 2026-11-04
Updated: 2026-12-08

## Decision

An agent ends a run by sending one of the step's outcomes, and the outcome holds only what the
agent alone knows. Tokens, time, versions and commits come from the record. Each step declares a
schema for each of its outcomes, and the flow reads the outcome as data. The
[kit design](../design/boxxy/kit.md) defines a step, and the
[software design](../design/boxxy/software.md) defines the outcomes of software work.

- When an agent's value fails the step's schema, the server records nothing and returns every
  schema issue.
- A build's outcome links each criterion to its evidence.
- The flow files each open item that an outcome names, under a key, so a second evaluation files
  none twice.
- `friction` names a target (a skill, a rule or a tool) and the change the agent suggests.

## Rejected alternatives

| Option                                                                                               | Why not                                                                                                   |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| a close-out: one typed report per phase kind, sent beside the attempt's result                       | the earlier decision: the server read a result and a close-out, and a flow could branch on neither as data |
| Entire's checkpoint fields as they stand: `intent`, `outcome`, `learnings`, `friction`, `open_items` | `intent` and `learnings` are free text that nothing acts on                                               |
| the agent reports its commits, CI and tokens                                                         | the record holds them, and an agent's report can be wrong                                                 |
| one outcome shape for every step                                                                     | a review, a build and a design end with different things to say                                           |
| retros filed as backlog items                                                                        | they pile up as items; with a named target they become proposals                                          |
| a status the agent sets                                                                              | boxxy derives an item's state from its history, and never from a typed status                             |

## Why

A review of a 60-issue sample from the tracker in use showed the useful history living in comments
as prose that agents wrote by hand, with the status field falling behind (measured on the sample).
Each field of an outcome is typed so that a flow can act on it: a criterion ties to evidence, an
open item becomes an item, and friction becomes a proposal for a named fix.

## Changes

- 2026-12-03: boxxy rejects a close-out that doesn't parse, and no longer fails the agent's attempt. boxxy no longer reads the evidence to decide that an item is done. The runner writes the merge close-out, and the server builds the review close-out.
- 2026-12-08: a step's typed outcome replaced the close-out.
