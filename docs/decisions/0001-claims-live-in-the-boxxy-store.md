# 0001: Claims live in the boxxy store

Date: 2026-11-04
Updated: 2026-12-08

## Decision

boxxy's own SQLite store writes every claim, in one write transaction.

- In that transaction, the claim reads the wanted runs, takes a seat in each limit the run counts
  in, and writes the attempt and its facts, or it writes nothing.
- The claim evaluates no flow. When an item's history changes, a refresh loop evaluates its flow
  outside any transaction, and stores the runs the flow wants only when the item has not changed
  since. The claim skips an item whose stored runs are stale.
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
  its own transaction before. The flow runs in a child process, so its evaluation happens outside
  any store transaction, and a change counter keeps a stale result from being stored.
