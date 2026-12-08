# hold-notice

boxxy tells the owner when a close-out or a rule puts an item on hold. The owner registers the
session that gets each notice with `boxxy notices register <gateway-id>`, and boxxy sends one notice
for each hold to that session, with the item and the reason.

## Sub-features

- register: `notices register` answers the session with the time it was set, and `notices show`
  prints it. Before any is registered, `notices show` prints `session: null`.
- send: when an item goes on hold, boxxy sends one notice to the registered session.
- unsent: while no session is registered, boxxy sends nothing, and `boxxy status` counts the notice
  under `notices.unsent`.
- refusals: `notices register` exits 2 with no gateway ID, and exits with an error for a name that
  is no gateway ID.

## How a user reaches it

- The owner runs `boxxy notices register` and `boxxy notices show`. The notice arrives in the
  registered atc session.
- An MCP client calls `notices_register` and `notices_show`.

## How to drive it

```wringer
bun verify boxxy run notices register workbench.3.owner-notes
bun verify boxxy run notices show
bun verify action file-item --title "Choose the theme source"
bun verify action run-session --close-out needs-owner --minutes 4
bun verify action tick
bun verify boxxy notices
bun verify boxxy run status
```

- `bun verify boxxy notices` reads the fake notifier that stands in for atc: each notice it took in
  this run, with the item, the reason and the session it went to.
- Read the notices before and after the hold. The list grows by one notice for the current item.

## Gotchas

- The notices of earlier checks stay in the list for the whole run, so find yours by the current
  item's ID, which `bun verify boxxy current` gives.
- The registered session stays for the run. To check the unsent path, run `bun verify up --restart`
  first, and register no session.
- The fake notifier never fails, so a failed send and its retry are out of reach here.
