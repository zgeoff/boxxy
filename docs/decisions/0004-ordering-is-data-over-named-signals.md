# 0004: Ordering is a sort key the deployment writes

Date: 2026-11-04
Updated: 2026-12-09

## Decision

A deployment orders work with its own code, and boxxy gives no ordering a meaning of its own.

- A pool is a match for the runs it takes and an `order` function that returns each run's sort key.
  The claim walks a pool's runs in ascending sort key.
- The server computes a run's sort key when the run is wanted and again when its item changes, so
  the claim runs no deployment code.
- Urgency and deferral are fields of the owner's item types, which a person sets by editing the
  item, and which a pool's match or order reads.
- A flow holds its own item when the item must wait.

## Rejected alternatives

| Option                                                                                                | Why not                                                                                                        |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| plug-in concepts: modules that register signals, gates, pool gates, waivers, admissions and views     | the earlier decision: the heaviest of three sketches, and a flow's hold and the two levers cover what it built |
| the smallest sketch: three planning facts and one `serves` link, each concept written into `decide()` | each new ordering idea changes a union type and `decide()`                                                     |
| a fixed list of concepts, built up front                                                              | it builds concepts before anything needs them                                                                  |
| named signals that boxxy computes, such as `expedited` and `oldest`, with expedite and defer levers   | the meaning of "urgent" sits in the server, where the deployment can't see or change it                        |

## Why

The order is the owner's policy, so it lives in the owner's code, typed by the item types the pool
takes, and the plan can show what a change moves. A stored sort key keeps the claim an index walk.
The plug-in design won a blind bake-off of three sketches, 31 against 29 and 28, and was the
heaviest of them: a wrong plug-in interface is costly because everything rests on it.

## Changes

- 2026-12-08: pools that list named signals replaced the plug-in concepts.
- 2026-12-09: a pool's order became a sort key the deployment writes, and the signals and the
  expedite and defer levers went.
