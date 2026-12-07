# 0002: One fresh session per run, and no permanent role sessions

Date: 2026-11-04
Updated: 2026-12-08

## Decision

Triage, design, build and review are steps of an item's flow, not standing roles. Each run of a
step starts a fresh session with its own recipe, and the session stops when the run settles. A
retry is a new attempt at the run. The [design index](../design/boxxy/README.md) defines steps,
runs and attempts.

A flow makes one exception, by name: a run started with `continues` picks up the session of an
earlier run of the same step, such as a build that answers a review's findings. The
[kit design](../design/boxxy/kit.md) defines `continues`.

## Rejected alternatives

| Option                                                               | Why not                                                                                                              |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| a permanent LLM session per role, such as a triage or review session | each one needs wake, restart, re-armed loops, event cursors and state files to stay alive, and its prompt goes stale |
| one long session that carries an item through every step             | spend, outcome and recipe can't be split by step, and a long session would have to move when its capacity runs low   |
| a fresh session for every run, with no exception                     | the earlier decision: a build that answers findings would start with none of the context of the build they are about |

## Why

The question boxxy answers is what one change costs to ship, split by step. A run with one recipe
and one typed outcome gives that split directly, and a recipe change becomes something a try can
compare. The upkeep of standing role sessions is a fixed cost: the older tool that runs them filed
about 26 to 30 maintenance issues a week on itself, flat across three weeks (measured).

## Changes

- 2026-12-08: the unit is a run of a step, where it was an attempt at a phase, and a flow may
  continue an earlier run's session with `continues`.
