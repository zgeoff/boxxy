# plan-ordering

The owner sets which item the runner claims next. `boxxy defer` holds an item back until a time or
until `boxxy undefer`, and `boxxy expedite` puts items at the front of their pools until
`boxxy unexpedite`. Each command answers the number of the lever it recorded.

## Sub-features

- defer: a deferred item gets no attempt on a tick, though it still shows the state `ready`.
- undefer: after `undefer`, the next tick claims the item.
- expedite: `expedite` takes one item or several, and puts them at the front in the order given.
  `--expires` ends the expedite at a time.
- unexpedite: `unexpedite` ends the expedite of one item.
- refusals: `defer` and `expedite` exit 2 with no `--reason`, and exit 1 with `NOT_FOUND` for an
  item that does not exist.

## How a user reaches it

- The owner runs `boxxy defer`, `boxxy undefer`, `boxxy expedite` and `boxxy unexpedite` with an
  item's ID or short reference.
- An MCP client calls `plan_defer`, `plan_undefer`, `plan_expedite` and `plan_unexpedite`.

## How to drive it

```wringer
bun verify action file-item --title "Sort the settings by use"
bun verify action file-item-beside --title "Sort the settings by name"
bun verify boxxy run -- item list --state ready
bun verify action tick
bun verify boxxy run status
```

- `action file-item-beside` files a second item and keeps the first open, so two items wait.
- Before the tick, defer one of the two with
  `bun verify boxxy run -- defer <item> --reason "<reason>"`. After the tick, `status` lists a live
  attempt for the other item only. Then run `bun verify boxxy run undefer <item>` and one more tick,
  and the deferred item gets its attempt.
- Expedite with `bun verify boxxy run -- expedite <item> --reason "<reason>"`.

## Gotchas

- The local rules let seven workers run at once, so one tick claims every ready item, and the order
  of two claims does not show which item an expedite moved. Check that `expedite` answers a lever,
  and say in `--not-reached` that you saw no reorder.
- `item show` shows no sign of a deferral. The missing attempt after a tick is what a user sees.
