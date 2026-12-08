# file-item

The owner files an item of work with `boxxy item file`, and boxxy stores it and answers its ID and a
short reference, such as `i-4`. The owner then reads it with `boxxy item show` or `boxxy item list`,
changes it with `boxxy item edit`, adds a note for the next attempt with `boxxy item note`, and
closes it with `boxxy item close`.

## Sub-features

- file: `item file` answers the new item's ID and its short reference. A new item shows the state
  `ready` and the position `triage`, round 1.
- show: `item show` takes the ID or the short reference, and shows the item with its notes,
  attempts, relations, evidence, pull requests and revisions.
- list: `item list` lists items newest first, and `--state`, `--text`, `--label`, `--repo` and
  `--limit` narrow the list.
- edit: `item edit` replaces only the fields its flags name, and `item show` lists the edit under
  `revisions` with the fields that changed.
- note: `item note` appends a note, which `item show` lists under `notes` with who wrote it.
- close: `item close` ends the item, which then shows the state `archived`. A live attempt of the
  item stays `closing` until a later tick ends it.
- refusals: the CLI exits 2 for a missing or unknown flag, and exits 1 with the server's code, such
  as `NOT_FOUND`, for an item that does not exist.

## How a user reaches it

- The owner runs `boxxy item file`, `item show`, `item list`, `item edit`, `item note` and
  `item close` with `BOXXY_URL` set to the server.
- An MCP client calls the same handlers through the tools of [owner-mcp](feature-owner-mcp.md).

## How to drive it

```wringer
bun verify action file-item --title "Follow the system theme"
bun verify boxxy run item show @current
bun verify boxxy run -- item edit @current --title "Follow the desktop theme"
bun verify boxxy run -- item note @current --text "The desktop setting wins."
bun verify boxxy run -- item list --text theme
bun verify boxxy run -- item close @current --reason "Not needed."
```

- `action file-item` runs `boxxy item file` with a repo, an outcome and one acceptance line, and
  makes the item current. To drive another flag of `item file`, such as `--label` or `--body`, run
  the command itself, with `--held` so no tick claims the item:
  `bun verify boxxy run -- item file --repo example/app --title "<title>" --outcome "<outcome>" --held "<reason>"`.
- Read the item by its short reference too. `item show` gives it in `item.ref`:
  `bun verify boxxy run item show <ref>`.

## Gotchas

- The local server knows one repo, `example/app`. `item file` exits 1 for any other repo.
- The clock is a fake that starts in 1970, so each time the item shows is a time of that clock.
- After `item close` on an item with a live attempt, `boxxy status` lists that attempt as `closing`
  until you run `bun verify action tick`.
