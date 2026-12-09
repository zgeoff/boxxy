# merge

After a review passes, an item waits on its pull request. When the pull request merges, boxxy marks
the item `done`, and the pull request shows `merged` with its merge time and commit. Under rules
with a merge phase, boxxy merges the pull request itself once the base branch's required checks pass
at the reviewed head.

## Sub-features

- waiting: after a passed review, the item shows `waiting` with the reason `pull request open`.
- watched merge: when the pull request merges on GitHub, boxxy's watch marks the item `done`, and
  `item show` lists the pull request as `merged`.
- merge step: under rules with a merge phase, a merge attempt reads the checks and merges at the
  reviewed head. `item show` lists the merge attempts with their outcomes, such as `merged`.
- facts: boxxy sends the merge to pepys, and the reports of [report-cost](feature-report-cost.md)
  read it there.
- blocked merge: a red check, a conflict or a merge that the forge refuses stops the merge step.
  Can't be driven: no command sets them on the fake forge.

## How a user reaches it

- Nobody runs a command. A person or boxxy merges the pull request, and the owner sees the result in
  `boxxy item show` and `boxxy item list --state done`.

## How to drive it

```wringer
bun verify action land-item --title "Show the theme in the header"
bun verify boxxy run item show @current
bun verify boxxy run -- item list --state done
```

- `action land-item` files an item, runs its triage, design, build and review sessions, and merges
  its pull request on the fake forge. boxxy's watch then sees the merge.
- To see boxxy's own merge step, hold an item at the sign-off and approve it, as
  [owner-signoff](feature-owner-signoff.md) says: two ticks after the approval, a merge attempt ends
  `merged`.
- To stop before the merge, run the sessions of [claim-settle](feature-claim-settle.md) yourself,
  and read the item after the passed review.

## Gotchas

- The local rules end at review, so no merge attempt runs for `land-item`: the harness merges the
  pull request. Only the rules of `action hold-at-signoff` run the merge step.
