# 0017: Named limits cap the runs going at once

Date: 2026-11-11
Updated: 2026-12-08

## Decision

A deployment caps running work with named limits. The
[kit design](../design/boxxy/kit.md#limits-and-pools) defines a limit, and the
[dispatch design](../design/boxxy/dispatch.md) describes how the claim takes seats.

- A limit has a maximum and a filter. A running attempt holds one seat in every limit whose filter
  its run matches.
- The claim takes all of a run's seats in one transaction, or takes none.
- A limit never sets a seat aside for one kind of work. A pool keeps a filter for the runs it takes
  and their order, and holds no count.
- An attempt that waits on a person, or sleeps, gives up its seats, and takes them again before it
  goes on. boxxy stops no running attempt to make room.

## Rejected alternatives

| Option                                                                                               | Why not                                                                                                                                |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| a pool with one slot for work that needs a person                                                    | the slot sits empty whenever no such work waits, and the number of worker machines is fixed                                            |
| a gate that holds items when a cap is reached                                                        | a gate runs before the claim, so two claims at the same time can both pass it, and the store still needs a check inside the claim      |
| a shared pool for the total, where a claim takes one slot in its own pool and one in the shared pool | a pool that names no shared pool escapes the cap, and a cap that crosses pools, such as one per repo, needs new code                   |
| one count of held slots across all pools                                                             | it allows one shared cap only, and when the store refuses a claim, boxxy can't tell the owner whether the pool or the count was full   |
| a seat held while an attempt waits on a person                                                       | a question that waits a day would hold an agent's seat for a day                                                                       |

## Why

The number of worker machines is fixed. A limit that sets no seat aside lets any work use every
machine, whereas a separate pool for one kind of work leaves a machine idle. Named limits also make
the next cap a one-line change to the deployment, such as a cap per repo or per worker.

## Changes

- 2026-12-08: this record keeps the one choice of the first version's scope that still holds, the
  named limits. The rest of that scope, with its phases and design modes, is gone.
