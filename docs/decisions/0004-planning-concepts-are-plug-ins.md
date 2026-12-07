# 0004: Ordering is data over named signals

Date: 2026-11-04
Updated: 2026-12-08

## Decision

A deployment orders work with data. The [kit design](../design/boxxy/kit.md#limits-and-pools)
defines a pool, and the [dispatch design](../design/boxxy/dispatch.md) describes how the claim
walks one.

- A pool is a filter for the runs it takes and a list of signal names for their order, such as
  `expedited` and `oldest`. The claim walks a pool's runs in that order.
- The deployment check refuses a pool that names an unknown signal.
- A lever is a fact about one item. `defer` leaves the item with no claimable run until the lever's
  time, and `expedite` puts its runs first in each pool that orders by `expedited`.
- A flow holds its own item when the item must wait.

## Rejected alternatives

| Option                                                                                                | Why not                                                                                                        |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| plug-in concepts: modules that register signals, gates, pool gates, waivers, admissions and views     | the earlier decision: the heaviest of three sketches, and a flow's hold and the two levers cover what it built |
| the smallest sketch: three planning facts and one `serves` link, each concept written into `decide()` | each new ordering idea changes a union type and `decide()`                                                     |
| a fixed list of concepts, built up front                                                              | it builds concepts before anything needs them                                                                  |

## Why

Policy stays data, so a change to order is a one-line change to a list that the owner can read and
the plan can show. The plug-in design won a blind bake-off of three sketches, 31 against 29 and 28,
and was the heaviest of them: a wrong plug-in interface is costly because everything rests on it.
With flows in the deployment, the logic that the concepts held has a home outside the claim.

## Changes

- 2026-12-08: pools that list named signals replaced the plug-in concepts.
