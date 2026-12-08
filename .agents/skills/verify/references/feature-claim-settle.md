# claim-settle

On each tick, the runner claims the next ready item and starts a worker session for the phase where
the item stands. The session's start hook binds it to the attempt, the session sends a close-out,
and the next ticks settle the attempt with the close-out's outcome and move the item to its next
phase. The local rules run triage, design, build and review, in that order.

## Sub-features

- claim: a tick gives a ready item one attempt in its phase, which `boxxy status` lists as live and
  `boxxy item show` lists under `attempts`.
- bind: `boxxy hook session-start` binds the agent session to the attempt, so
  `boxxy attempt current` answers that attempt.
- close-out: the first valid close-out is final. The attempt settles `succeeded` with the
  close-out's outcome, such as `accepted` for triage or `designed` for design.
- next phase: after the settle, the item's position names the next phase, and the next tick claims
  it there.
- pull request: a build links the pull request that `gh pr create` printed, through the
  post-tool-use hook, and `item show` lists it under `pullRequests`. After a passed review the item
  shows `waiting` with the reason `pull request open`.
- wake: an attempt sleeps when the runner reads its session as suspended. `boxxy item wake <item>`
  asks the runner to wake the item's sleeping attempt, and answers `not-sleeping` when the item has
  none.

## How a user reaches it

- The owner only files the item. The runner's tick does the rest, on a timer in a deployed server.
- The owner runs `boxxy item wake` to ask for the wake of a sleeping attempt.
- A worker session runs `boxxy hook session-start` from its agent's hook, and
  `boxxy attempt close-out` when its work is done.

## How to drive it

```wringer
bun verify action file-item --title "Read the system theme"
bun verify action run-session --close-out accepted --minutes 4
bun verify boxxy run item show @current
bun verify action run-session --close-out designed --minutes 10
bun verify action open-pull-request
bun verify action run-session --close-out built --minutes 12 --pull-request opened
bun verify action run-session --close-out passed --minutes 8
bun verify boxxy run status
```

- `action run-session` runs one whole attempt of the current item: a tick claims it, the hook binds
  the session, the session closes out with the preset, and two ticks settle it. Its answer is the
  settled attempt. Run one per phase, in the pipeline's order.
- `--pull-request opened` makes a `built` or `blocked` session link the pull request that
  `action open-pull-request` opened.
- To see a claim with no session, run `bun verify action tick`, then read `boxxy status`.
- To send a close-out of your own, drive the session as
  [session-commands](feature-session-commands.md) says.

## Gotchas

- `run-session` fails with `check-failed` when its tick claims no attempt for the current item:
  another open item took the claim, the runner is paused, or the item is held or done.
- A preset for the wrong phase fails at the close-out, and the attempt stays live. Run
  `bun verify up --restart` to start clean.
- `item wake` answers `not-sleeping` on `local`: the harness's fake worker never reports a session
  as suspended, so no attempt sleeps. Say so in `--not-reached` when your change touches the wake.
- The close-out presets are fixed bodies. `needs-owner` and `blocked` hold the item, as
  [hold-recovery](feature-hold-recovery.md) says.
