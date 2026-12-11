# Items and the refresh loop

An item is one piece of work that a deployment's flow drives, such as a bug to fix. Dispatch files
each item once, routes it to its flow at the filing, and keeps its evaluation fresh: the refresh
loop evaluates each stale item in its version's evaluator, writes what the flow asked for, and
places each wanted run in a pool. The dispatch module `@boxxy/dispatch` holds the item calls and the
loop, and the SQLite adapter `@boxxy/store-sqlite` stores the items. Read [dispatch](./dispatch.md)
for the change count, the stored evaluation and the claim, and [the engine](./engine.md) for what an
evaluation holds.

## Filing, editing and ending

`fileItem` routes a new item in its version's evaluator, outside any transaction. Then, in one
transaction, it writes the item with the flow it routed to and writes `item.filed`, which names that
flow. No later evaluation routes the item again, so a changed route applies only to items filed
after the change. Under a key the store already holds, `fileItem` files nothing and answers
`exists`. On a refused route, it files nothing and answers `refused` with the fault. A new item is
stored stale, so the refresh loop evaluates it. Its version, `live` or pinned to a hash, is set at
the filing and never changes.

`editItem` writes `item.edited` with each part that changed, title, body or fields, and counts a
change. An edit that changes nothing writes nothing. `writeMessage` writes `message.received` and
the `message` entry. A close writes the `close` entry and ends the item in the same transaction, so
its fact is the item's `item.ended`. Each of the three answers `not-found` or `ended` for an item
the store doesn't hold or that has ended.

An item ends through a close or through an evaluation whose verdict is `end`. The transaction that
ends it writes `item.ended`, removes its wanted runs, and writes a `cancel` entry for each key with
an open attempt that no `cancel` entry stopped yet. It also writes a `filed-item-ended` entry into
each open item whose stored filings hold the ended item's key, so the item that filed it sees the
end at its next evaluation.

## The refresh loop

`runRefresh` evaluates each stale open item until it is fresh, and answers how many items were
stale. First, it adds 1 to the change count of each open item on `live` whose stored evaluation ran
on another version than the live version it is given. So a new live version makes each such item
stale, and the loop evaluates it again under that version and places its runs again. Until the next
`runRefresh`, the claim still offers the runs the old version placed. For each item, the loop reads
the item, its change count, its history, its going keys, its return counts, its wanted times and its
stored filings in one transaction. Then it evaluates the item in the evaluator of the item's
version: the live version for an item on `live`, else the version the item is pinned to.

The loop never evaluates these stale items again, so each stays stale:

- a pinned item whose version the server no longer keeps;
- a try item whose stored evaluation holds with `draft expired`, so the hold that
  [a draft's expiry](./server.md#drafts-and-tries) writes stays, even after a restart.

Outside any transaction, the loop then checks each filing under a key the store holds no item under.
The filing is an `unknown-item-type` fault when the item's version lacks its item type, and a
`filing-refused` fault when it doesn't route in that version. A filing under a key the store holds
skips both checks and binds to the item that holds the key, open or ended. It is a `filing-refused`
fault unless that item runs in the filing item's try, or outside any try when the filing item does.
Then the loop places the item's wanted runs with one `order` request to the live version's
evaluator, which answers each run's pool and sort key. A failed check or a failed order holds the
item with the reason `flow fault` and that one fault, and the evaluation writes no intent.

The loop writes in one transaction, and only while the item is still open and its change count still
holds the value it read. When the count moved, it writes nothing and reads the item again. When the
item ended meanwhile, such as through a close or another refresh, it writes nothing, so the item
gets one `item.ended`. When another refresh already wrote an evaluation at that count, it writes
nothing and keeps that refresh's runs. When another item took a filing key after the filing check
found it free, the loop writes nothing and reads the item again, so the filing binds to the item
that holds the key, or faults when that item runs outside the try. The transaction writes:

- the stored evaluation and its wanted runs, through the evaluation write;
- a `cancel` entry and `run.cancelled` for each cancel intent;
- a `report` entry and `report.sent` for each report intent, naming the reporter the flow binds the
  report to;
- each new filing, as an item that runs on the filing item's version and its try, with `item.filed`;
- a `filed-item-ended` entry for a filing under a key whose item has already ended;
- the item's end, when the verdict is `end`.

The stored evaluation goes first, so each `cancel` and `report` entry under a key the new evaluation
read counts a change. The item then stays stale, and the loop evaluates it again over its own
entries. The loop never writes a second `cancel` or `report` entry under a key, so it stops once an
evaluation writes no entry. A flow that files a new item on every evaluation never lets the loop
stop.

The engine writes filing keys as the flow wrote them. The loop stores each filing of a try item
under `<try id>/<key>`, and strips that scope from each filing key in the history and the going keys
it passes to the engine, so the replay sees the keys the flow wrote. Step, report and retry keys are
stored as the flow wrote them, even when they start with the try id. The stored evaluation's filings
hold the scoped keys, and keep each key the item ever filed under, so an evaluation that faults or
files nothing leaves each filing bound.

Each item keeps the cause of its latest change, from the last transaction that counted a change for
it: that transaction's first fact about the item, or else its first fact. Two items that one
evaluation files then each get their own `item.filed` as their cause. A transaction that writes no
fact keeps the cause before it. The stored evaluation records that cause as its `trigger`, and an
item a flow files records it in its `filedBy`.
