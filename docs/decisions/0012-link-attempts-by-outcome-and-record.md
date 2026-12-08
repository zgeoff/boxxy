# 0012: Link an attempt to its pull request by its outcome, and to its commits by the record

Date: 2026-11-04
Updated: 2026-12-08

## Decision

boxxy links an attempt to its pull request by the outcome that the attempt's own session sends, and
to its commits by what the worker host reports.

- The outcome of the step that opens a pull request names it, and the head it pushed. Only the
  session of an attempt can finish that attempt, so the pull request is tied to the attempt that
  sent it.
- The record carries the commit each attempt started at, in the bag the worker records at the
  start.
- The merge job refuses a pull request in a repo outside its configuration.

## Rejected alternatives

| Option                                                        | Why not                                                                                         |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| a commit trailer with the attempt id, and a hook on `gh pr create` | the earlier decision: an agent had to add the trailer, and each session needed the hook installed |
| match by time window and file overlap                         | Entire's 15-minute file-overlap matching links the wrong session (research)                     |
| a pull request named in the session's scope                   | the scope check proves the pull request exists, not that the session opened it                  |
| a link assumed from the item's branch or title                | nothing proves the attempt made the change                                                      |

## Why

Every outcome query, such as cost to land, survival, reverts and findings per recipe, depends on
this link. A typed outcome that only the attempt's own session can send gives the pull request,
and the start commit and the pushed head bound what the attempt changed, with nothing for an agent
to remember.

## Changes

- 2026-12-03: both links are built. boxxy never writes the trailer. An agent adds it when it has
  the attempt ID, from `{{ attempt_id }}` in its recipe's prompt or from `attempt.current`.
- 2026-12-08: the outcome and the record's commits replaced the trailer and the hook.
