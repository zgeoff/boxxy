# 0001: Claims live in the boxxy store

Date: 2026-11-04
Updated: 2026-12-08

## Decision

boxxy's own SQLite store writes every claim, in one write transaction. The
[dispatch design](../design/boxxy/dispatch.md) describes the claim.

- In that transaction, the claim reads the wanted runs, takes a seat in each limit the run counts
  in, and writes the attempt and its facts, or it writes nothing.
- The claim evaluates no flow. The engine evaluates an item's flow in the transaction that changes
  the item's history, and stores the runs the flow wants.
- pepys stays a fact log and never claims. The store ships each fact to pepys through an outbox.
- A standby process on the same store file follows, so that one dead process does not stop
  dispatch.

## Rejected alternatives

| Option                                             | Why not                                                                                                                                              |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| a claim primitive in pepys, with no separate store | pepys orders facts only within one stream, and the run and its seats span more than one stream, so "all or none" needs a new cross-stream primitive |
| the claim reads pepys's read tables                | pepys has no read across consumer files                                                                                                              |
| decide outside a transaction, then claim           | a fact that lands between deciding and claiming is missed, which the planning bake-off's judge found as a fault                                      |
| decide inside each claim's transaction             | the earlier decision: each claim worked out every open item's position again, because the store kept none                                            |

## Why

A claim is a policy decision over boxxy's own state, and it needs an atomic compare-and-set write
that pepys does not have. Storing the wanted runs when the history changes keeps the claim to a
read of rows that are already decided, inside the same store. The cost of this choice is one store
process, which the standby covers.

## Changes

- 2026-12-08: the claim reads stored wanted runs and evaluates nothing. It ran `decide()` inside
  its own transaction before.
