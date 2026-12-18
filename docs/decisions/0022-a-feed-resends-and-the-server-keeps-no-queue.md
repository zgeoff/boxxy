# 0022: A feed resends, and the server keeps no queue of events

- Date: 2026-12-19
- Decided by: the owner
- Status: decided

## Decision

Let a plug-in's feed hand each event to the server with `deliver`, and answer `filed`, `retry` or
`refused`. When the answer is `retry`, the feed sends the payload again later. The server stores no
event, no feed position and no state for a source. A source learns which items it has open from the
store, through the keys of its open items.

Read [how the server runs item sources](../architecture/work/item-sources.md).

## Why

- The outside system a feed reads already holds its own history, so a queue in boxxy would be a
  second copy of it.
- A queue needs a table, a cursor and a cleanup, and each of them would have to know what an event
  is. The core stays generic when an event is a name and a payload.
- A source that returns nothing for a key it finds in `live` makes a repeated payload harmless, so
  resending costs nothing.

## Rejected alternatives

| Option                                                     | Why not                                                                                        |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Store each event and its position in boxxy                 | It adds a table, a cursor and a cleanup, and keeps a second copy of what the outside system holds. |
| Give a source the whole open items instead of their keys   | No source needs more than the keys, and the whole items would tie sources to the item shape.   |
