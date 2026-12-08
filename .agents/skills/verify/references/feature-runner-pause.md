# runner-pause

The owner stops the runner from starting new work with `boxxy runner pause`, and starts it again
with `boxxy runner resume`. `boxxy status` shows whether the runner is paused, with who paused it,
when and why, beside the limits, the live attempts, the unsent notices and the outbox.

## Sub-features

- pause: `runner pause` answers `paused: true`. While paused, a tick starts no attempt for a ready
  item.
- reason: `runner pause --reason` stores one sentence, which `status` shows under `pause` with the
  actor and the time.
- resume: `runner resume` answers `paused: false`, `status` shows `pause: null`, and the next tick
  claims the waiting item.
- status: `status` lists each live attempt with its item's title, and the limits of the rules.

## How a user reaches it

- The owner runs `boxxy runner pause`, `boxxy runner resume` and `boxxy status`.
- An MCP client calls `runner_pause`, `runner_resume` and `runner_status`.

## How to drive it

```wringer
bun verify boxxy run -- runner pause --reason "Deploying."
bun verify action file-item --title "Remember the window size"
bun verify action tick
bun verify boxxy run status
bun verify boxxy run runner resume
bun verify action tick
bun verify boxxy run item show @current
```

- While the runner is paused, a tick gives the new item no attempt, and `status` shows
  `paused: true`. After the resume, the next tick gives the item one attempt, which `item show`
  lists.

## Gotchas

- A check that stops between the pause and the resume leaves the runner paused, and every later
  `action run-session` then fails with `check-failed`. Run `bun verify boxxy run runner resume`
  before you drive anything else.
- A pause stops new claims only. An attempt that was live before the pause still settles.
