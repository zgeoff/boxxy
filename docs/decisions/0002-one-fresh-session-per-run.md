# 0002: One fresh session per run

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

Boxxy runs triage, design, build and review as steps in an item's flow. By default, Boxxy starts
a fresh session for each run of an agent step. Boxxy uses one recipe per run and stops the
session when the run settles. Boxxy starts a new attempt at the same run on each retry.

When you set `continues` for a run, name an earlier run of the same step. Boxxy resumes that run's
session.

## Why

- The owner can measure the cost to ship an item by step and compare recipe results because each
  run has one recipe and one typed outcome.

## Rejected alternatives

| Option                                          | Why not                                                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| A permanent session for each role               | Boxxy would have to wake and restart each session, track where it left off and keep its prompt current. |
| One session for the whole item                  | When the session ran low on capacity, Boxxy would have to move the whole item's session.                |
| A fresh session for every run without exception | The agent addressing review findings would start without the context of the build under review.         |
