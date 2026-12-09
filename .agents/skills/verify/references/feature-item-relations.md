# item-relations

The owner relates two items with `boxxy relation add <source> <type> <target>`, or files an item
with `--blocked-by`. An item that an open item blocks shows the state `blocked`, and the runner
starts no attempt for it.

## Sub-features

- add: `relation add` adds the relation, and `item show` lists it on both items with its type and
  who added it.
- blocked-by: `item file --blocked-by <item>` files the item with a `blocks` relation from the item
  named, in one step.
- blocked state: the target of a `blocks` relation shows `blocked` while the source is open.
- remove: `relation remove` ends the relation, and the blocked item shows `ready` again.
- refusals: `relation add` refuses an unknown relation type, and says why.

## How a user reaches it

- The owner runs `boxxy relation add` and `boxxy relation remove`, with IDs or short references.
- The owner passes `--blocked-by` to `boxxy item file`.
- A session relates the item it works on to another in its close-out, under `relations`.

## How to drive it

```wringer
bun verify action file-item --title "Sort the settings"
bun verify boxxy run -- item file --repo example/app --title "Group the settings" --outcome "The settings sit in groups." --blocked-by @current
bun verify boxxy run -- item list --state blocked
bun verify action tick
bun verify boxxy run status
```

- The second line files an item that the current item blocks. Take its short reference from the
  answer, and read it with `bun verify boxxy run item show <ref>`: `relations` holds the `blocks`
  relation, and `item.derived.state` reads `blocked`.
- After the tick, `status` lists a live attempt for the blocker and none for the blocked item.
- To add a relation from a close-out, start a session with `bun verify action start-session`, and
  close it out by the steps in [session-commands](feature-session-commands.md), with
  `"relations":[{"type":"blocks","target":"<item ID>"}]` in the body. After
  `bun verify action end-session --attempt <attempt>`, `item show` of the target lists the relation,
  added by the runner.
- Remove the relation with `bun verify boxxy run relation remove <source> blocks <target>`. Add one
  for another pair of items with `bun verify boxxy run relation add <source> blocks <target>`.

## Gotchas

- `relation remove` succeeds on a relation that does not exist. Read `removed` in its answer to see
  whether it ended one.
- `relation add` fails with a server error for a pair and type that a `relation remove` ended. To
  drive the add again, use another pair of items, or run `bun verify up --restart`.
