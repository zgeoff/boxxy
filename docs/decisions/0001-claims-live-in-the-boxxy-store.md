# 0001: Claims live in the boxxy store

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

boxxy claims a wanted run in its own SQLite store. In one transaction, boxxy checks that the stored
flow evaluation is fresh, takes a seat in every limit that applies to the run, and records the
attempt and its facts. If boxxy cannot take every seat, it writes nothing. boxxy evaluates flows
outside any store transaction. pepys only logs facts. A standby uses the same SQLite file.

## Why

- Two claimants cannot take the same run or the last seat under the same limit because boxxy takes
  the run and its seats in one transaction.
- By checking the stored evaluation, boxxy can tell whether the run is still wanted without
  reevaluating every open item for each claim.

Read [how boxxy chooses runs and reserves seats](../architecture/work/scheduling.md).

## Rejected alternatives

| Option                                                      | Why not                                                                           |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Add claims to pepys                                         | boxxy would have to write across streams to take the run and its seats together.  |
| Use pepys's read tables to choose a run                     | boxxy would need a single view across consumers to decide whether to claim a run. |
| Decide outside the transaction and skip the freshness check | A fact can change which runs are wanted before boxxy writes the claim.            |
| Evaluate the flow inside each claim                         | boxxy would reevaluate every open item for each claim.                            |
