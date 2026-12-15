# 0002: One fresh session per run

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

By default, Boxxy starts a fresh session for each run of an agent step. Boxxy runs triage, design,
build and review only as steps in an item's flow. Boxxy uses one recipe per run and stops the session
when the run settles. On each retry, Boxxy starts a new attempt for the same run.

To reuse a session, use `continues` in the flow to name an earlier run of the same step.

See [how Boxxy starts and resumes agent sessions](../architecture/work/attempts.md#agent-sessions).

## Why

- The owner can measure the cost to ship an item by step and compare recipe results because each
  run has one recipe and one typed outcome.

## Rejected alternatives

| Option                                          | Why not                                                                                            |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| A permanent session for each role               | Boxxy would have to wake and restart each session, track its progress and keep its prompt current. |
| One session for the whole item                  | When the session ran low on capacity, Boxxy would have to move the whole item's session.           |
| A fresh session for every run without exception | The agent addressing review findings would start without the context of the build under review.    |
