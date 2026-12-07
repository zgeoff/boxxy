# held-items

The owner files an item that boxxy must leave alone with `boxxy item file --held <reason>`. A held
item shows the state `held` with its reason, no tick starts work on it, and no session sees it. The
owner starts it with `boxxy item release`.

## Sub-features

- held filing: `item file --held` files the item in the state `held`, with the reason it was given.
- unstarted: a tick starts no attempt for a held item, and `expedite` does not start one either.
- list: `item list --held` lists the held items only.
- hidden from sessions: `attempt list-items` leaves held items out, and `attempt show-item` answers
  `NOT_FOUND` for one.
- release: `item release` answers `released`, the item shows `ready`, and the next tick starts its
  triage. `item release` exits 1 for an item that is not held.
- retry: `item retry` exits 1 for a held item, so a release always starts at triage.

## How a user reaches it

- The owner passes `--held` to `boxxy item file`, and runs `boxxy item list --held` and
  `boxxy item release`.
- An MCP client passes `held` to `item_file`, and calls `item_release`.

## How to drive it

```wringer
bun verify boxxy run -- item file --repo example/app --title "Sort the settings" --outcome "The settings sort by name." --held "Waiting for the design."
bun verify boxxy run -- item list --held
bun verify action tick
bun verify boxxy run status
```

- The first line answers the item's short reference. After the tick, `status` lists no attempt for
  the item.
- Release it with `bun verify boxxy run item release <ref>`, run one more tick, and read
  `bun verify boxxy run item show <ref>`: it lists a triage attempt.

## Gotchas

- A released item is open and not current, so `action file-item` never closes it. Close it with
  `boxxy run -- item close` when you finish, or its attempt takes the claims of later checks.
- A held item differs from an item on hold. A hold comes from a close-out or a rule, as
  [hold-recovery](feature-hold-recovery.md) says, and `item retry` lifts it.
