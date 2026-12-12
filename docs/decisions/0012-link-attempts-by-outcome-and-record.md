# 0012: Link attempts to pull requests and commits

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

When an agent opens a pull request during an attempt, the agent reports the pull request and the
pushed head commit. Only the attempt's own session can submit its outcome. boxxy links the attempt to its commits using
that head commit and the commit the worker records at the start of the attempt. The merge job accepts only configured repos.

See [what agents report](0009-outcomes-hold-what-only-the-agent-knows.md#decision).

## Why

Identify which attempt did the work to measure what it costs to land a change, check whether the
change survives, and count the review findings each recipe produces. The agent can leave
attribution to boxxy, which uses the session's outcome and the worker's record.

## Rejected alternatives

| Option                                                                            | Why not                                                                         |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Add the attempt ID as a commit trailer and run a hook when opening a pull request | The agent would have to add the trailer, and every session would need the hook. |
| Match by time and overlapping files                                               | Agents in two sessions can touch the same files around the same time.           |
| Use a pull request named in the session's scope                                   | The pull request can exist before the session starts.                           |
| Infer the link from the work item's branch or title                               | Agents can work on the same item in multiple attempts.                          |
