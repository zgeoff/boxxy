# owner-signoff

In a rules file, the owner can ask to sign off each pull request that edits a matched path, such as
a skill. The merge step then holds the item until the owner answers. The owner reads the waiting
items with `boxxy signoff list`, and answers one with
`boxxy item signoff <item> --head <head> --verdict`. The owner answers `approve` to let the merge
through at that head, or `send-back` to return the item to build with the owner's findings.

## Sub-features

- hold: an item whose pull request edits a matched path shows a hold with the reason
  `owner sign-off`, and its merge attempt ends `needs-signoff`.
- list: `signoff list` shows each waiting item with its title, pull request, the head to answer, and
  the rules and paths that matched.
- approve: after `--verdict approve` at the waiting head, the next ticks run a merge attempt that
  ends `merged`, the item shows `done`, and the item leaves `signoff list`.
- send back: `--verdict send-back` needs `--findings` or `--findings-file`. The merge attempt ends
  `changes-requested`, the item goes back to build, and the build's launch prompt holds the
  findings.
- one head per answer: a sign-off covers only the head it names. After a new commit and a passed
  review, the item waits again at the new head. An answer at another head is refused.

## How a user reaches it

- The owner runs `boxxy signoff list` and `boxxy item signoff`.
- An MCP client calls `signoff_list` and `item_signoff`.

## How to drive it

```wringer
bun verify action hold-at-signoff
bun verify boxxy run signoff list
bun verify boxxy run item show @current
```

- `action hold-at-signoff` files an item, builds it, passes its review and runs the merge attempt
  that holds it. Its answer and `signoff list` give the head that waits.
- Answer with the head from `signoff list`:
  `bun verify boxxy run -- item signoff @current --head <head> --verdict approve`, or
  `--verdict send-back --findings "<findings>"`.
- After an approval, run `bun verify action tick --minutes 1` twice, and read `item show`.

After a send-back, these commands take the item through the rework build to a new head:

```wringer
bun verify action tick --minutes 1
bun verify action run-session --close-out built --minutes 6
bun verify action push-commit
```

- Read the rework build's prompt with `bun verify boxxy run attempt get <attempt>`, under
  `spawnRequest.prompt`, with the attempt ID that `run-session` answered.
- `action push-commit` adds a commit to the pull request and answers its head. Pass the review at
  that head with `bun verify action run-session --close-out passed --minutes 4 --head <head>`, and
  run one more `action tick --minutes 1`: the item waits again, at the new head.

## Gotchas

- `hold-at-signoff` closes the open items and loads rules with a sign-off rule and a merge phase.
  The next `action file-item` puts the usual rules back.
- Move the clock with `action tick --minutes 1` after each answer. The merge step drops a send-back
  that is no later than the merge attempt it answers.
- The matched path and the heads come from the harness. Read them from `signoff list`, and write
  none of them into this file.
