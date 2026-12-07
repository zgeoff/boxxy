# hold-recovery

When a session closes out that it needs the owner, or that it is blocked, boxxy puts the item on
hold: the item's position reads `hold` with the reason and the phase to go back to, and no tick
claims it. The owner lifts the hold with `boxxy item retry`, and `--phase` chooses the phase the
next attempt works.

## Sub-features

- hold: after a `needs-owner` triage or a `blocked` build settles, the item shows the state
  `waiting` with that reason, and its position shows `kind: hold`.
- retry: `item retry` lifts the hold and resets the attempt counts. The item shows `ready` again, in
  the phase the hold named.
- retry to a phase: `item retry --phase <phase>` sets the position to that phase, in a new round. It
  exits 1 for a phase the pipeline lacks.
- next attempt: the next tick claims the item in the chosen phase.

## How a user reaches it

- The owner sees the hold in `boxxy item show`, and runs `boxxy item retry`.
- An MCP client calls `item_retry`.

## How to drive it

```wringer
bun verify action file-item --title "Pick the theme in the settings"
bun verify action run-session --close-out needs-owner --minutes 4
bun verify boxxy run item show @current
bun verify boxxy run -- item retry @current --phase design
bun verify action run-session --close-out designed --minutes 10
bun verify boxxy run item show @current
```

- After the `needs-owner` session, `item show` gives the hold in `item.position`. After the retry
  and the next session, `attempts` lists a design attempt.
- For a hold from a build, take the item through `accepted` and `designed` sessions, open a pull
  request, and run a build with `--close-out blocked --pull-request opened`. A retry to `review`
  then needs that pull request for its `passed` review.

## Gotchas

- An item on hold shows the state `waiting`, as an item with an open pull request does. Tell them
  apart by `item.position.kind`.
- The sign-off hold is lifted by the owner's sign-off, as [owner-signoff](feature-owner-signoff.md)
  says.
