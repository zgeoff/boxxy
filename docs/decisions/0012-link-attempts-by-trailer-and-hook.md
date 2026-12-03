# 0012: Link attempts to commits by trailer and to PRs by hook

Date: 2026-11-04
Updated: 2026-12-03

## Decision

boxxy links an attempt to its commits and PRs only from evidence. [Linking a pull
request](../architecture/interfaces/github.md#linking-a-pull-request) and
[the pull request watch](../architecture/interfaces/github.md#the-pull-request-watch) describe both
links.

- **Commits:** a commit links to its attempt by a trailer with the attempt id.
- **PRs:** a PostToolUse hook that sees `gh pr create` records the PR against the attempt, from the
  command's own output.

## Rejected alternatives

| Option                                         | Why not                                                                     |
| ---------------------------------------------- | --------------------------------------------------------------------------- |
| match by time window and file overlap          | Entire's 15-minute file-overlap matching links the wrong session (research) |
| a PR named in the session's scope              | the scope check proves the PR exists, not that the session opened it        |
| a link assumed from the item's branch or title | nothing proves the attempt made the change                                  |

## Why

Every outcome query, such as cost to land, survival, reverts and findings per recipe, depends on
this link. Entire's commit trailer keeps its link through rebase, cherry-pick and squash (research),
so a trailer survives the merge train's rebases (see [0011](./0011-merge-train-rules.md)). The
hook reads the PR number from the command that created it, so the link points to the attempt that
opened the PR.

## Changes

- 2026-12-03: both links are built. boxxy never writes the trailer itself: an agent adds it only when its recipe's prompt includes `{{ attempt_id }}`.
