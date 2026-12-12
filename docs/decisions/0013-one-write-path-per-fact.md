# 0013: One write path per fact

- Date: 2026-11-04
- Decided by: the owner
- Status: decided

## Decision

Give each kind of fact one write path. In every code path that can first encounter a fact, record
it through that write path before continuing.

## Why

When we switched the merge gate to a read-only command, boxxy stopped recording answers to review
findings. People kept fixing findings and saw the gap only when a measurement came back empty.

## Rejected alternatives

| Option                                      | Why not                                                                 |
| ------------------------------------------- | ----------------------------------------------------------------------- |
| Call the writer from only one workflow      | You can change that workflow and stop recording facts without noticing. |
| Write a separate copy in each workflow      | Readers have to choose which copy to trust when the copies disagree.    |
| Recover missing facts later with a backfill | Readers can get wrong results before anyone finds the gap.              |
