# 0002: One fresh session per run

- Date: 2026-11-04
- Updated: 2026-12-28
- Decided by: the owner
- Status: decided

## Decision

By default, Boxxy starts a fresh session for each run of an agent step. Boxxy runs triage, design,
build and review only as steps in an item's flow. Boxxy uses one recipe per run and stops the session
when the run settles. On each retry, Boxxy starts a new attempt for the same run. When a
worker takes an attempt back with `not-now` after its session started, and the run's next attempt
uses the same worker and function, Boxxy asks the worker to continue the session, if the worker
supports that. Otherwise the new attempt starts as any other does.

To reuse a session across runs, use `continues` in the flow to name an earlier run of the same step.

See [how Boxxy starts and resumes agent sessions](../architecture/work/attempts.md#agent-sessions).

## Why

- The owner can measure the cost to ship an item by step and compare recipe results because each
  run has one recipe and one typed outcome.
- A worker answers `not-now` for a condition of its host or account, such as a usage limit. Nothing is
  wrong with the run, so the agent keeps the work it did before the return.

## Rejected alternatives

| Option                                          | Why not                                                                                            |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| A permanent session for each role               | Boxxy would have to wake and restart each session, track its progress and keep its prompt current. |
| One session for the whole item                  | When the session ran low on capacity, Boxxy would have to move the whole item's session.           |
| A fresh session after a `not-now` return        | The agent would do again the work it did before the worker took the run back.                       |
| A fresh session for every run without exception | The agent addressing review findings would start without the context of the build under review.    |
