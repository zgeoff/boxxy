# 0013: One write path per fact

- Date: 2026-11-04
- Decided by: the owner
- Status: decided

## Decision

Give each kind of fact one write path. Wherever code can first encounter a fact, record
it through that write path before continuing.

See [how boxxy records facts](../architecture/records/facts-and-delivery.md#facts-and-item-history).

## Why

When we switched the merge gate to a read-only command, the review tool stopped recording answers to review
findings. People kept fixing findings and noticed the missing answers only when a measurement came
back empty.

## Rejected alternatives

| Option                                      | Why not                                                                           |
| ------------------------------------------- | --------------------------------------------------------------------------------- |
| Call the writer from only one workflow      | When you change that workflow, you might miss that boxxy stopped recording facts. |
| Write a separate copy in each workflow      | Readers have to choose which copy to trust when the copies disagree.              |
| Recover missing facts later with a backfill | Readers can get wrong results before anyone finds the gap.                        |
