# Dispatch

Dispatch decides which wanted run starts next, runs each claimed attempt through its worker, and
writes the result into the item's history. It writes each fact into the outbox in the transaction of
the change the fact records, and the sender feeds the outbox to sinks and reporters in sequence
order. The claim reads the wanted runs and seats from the store, and the live version's limits and
pools from the policy. Each wanted run arrives with its pool and its sort key, computed when the
item's evaluation was stored. So the claim runs no flow and no deployment code, and its cost grows
with the count of wanted runs, not of open items. The dispatch module `@boxxy/dispatch` holds the
items' filings, edits, closes and messages, the refresh loop, the claim, the attempt's moves,
cancels and retries, the store port, the write of a stored evaluation and the sender.

Read [items and the refresh loop](./items.md) for how an item is filed, ends and gets its
evaluation. The SQLite adapter `@boxxy/store-sqlite` implements the port.

```mermaid
flowchart LR
  person -->|"file, edit, close, message"| store[(store)]
  store -->|"stale items"| refresh[the refresh loop]
  refresh <-->|"evaluate, route, order"| evaluator[the version's evaluator]
  refresh -->|"evaluation, wanted runs, entries"| store
  store -->|"wanted runs, seats"| claim[the claim]
  policy[limits, pools] --> claim
  claim -->|"attempt, seats, change"| store
  store -->|"open attempts"| tick[the attempt tick]
  tick <-->|"start, read, stop"| worker
  tick -->|"history entry, freed seats, change"| store
  person -->|"retry, cancel"| store
  store -->|"facts, in sequence"| sender
  sender -->|"batches"| sinks
  sender -->|"deliveries"| reporters
```

A wanted run is one start the item's flow asked for that no attempt has taken yet. A seat is one
place in a limit: a claimed attempt holds one in each limit that counts it. An item's change count
goes up by 1 for each cause that can change its evaluation: its filing, an edit, a message, a close,
a filed item's end, a claim, settle or return under one of its keys, and, for an item on `live`, a
new live version. A `cancel`, `retry` or `report` entry counts only when the stored evaluation read
its key, when the item has no stored evaluation yet, or when the item is stale. An item is stale
while its change count has moved past the count its stored evaluation was computed at.

A worker, such as an agent session host, runs an attempt for boxxy. Dispatch reaches it through the
worker port, which the model lib declares with its start request, its readings and the promises each
call keeps. A return ends an attempt through no fault of the work, such as a full host or a lost
session: the attempt keeps its number, writes no history entry, and the run waits again.

Read [the kit](./kit.md#limits-and-pools) for what a deployment writes for a limit and a pool, and
[the engine](./engine.md#results-and-attempts) for how the history and the return counts spend a
recipe's budgets. Dispatch doesn't ask a worker to forget an item's attempts yet, so read that in
[the dispatch design](../design/boxxy/dispatch.md#constraints). Dispatch writes the facts
`item.filed`, `item.edited`, `item.ended`, `message.received`, `report.sent`, `attempt.claimed`,
`attempt.started`, `attempt.returned`, `attempt.settled`, `run.cancelled` and `run.retried`.

## The field bag

A limit and a pool match a run on its field bag: the item's text, number and boolean fields as text,
then the fields the flow passed to the start, then `type`, `step`, `recipe`, `worker` and `version`.
A later field wins over an earlier one, so an item field named `step` never changes which pool takes
the run. A match names kit objects, and the bag holds their names, so two steps with one name match
as one step. A match on an item field compares the bag's text with the match value as text, so
`urgent: true` matches the text `true`. The claim also takes a version's manifest, whose matches
name each kit object by its name.

## Pools and sort keys

A run sits in the first pool, in the policy's order, whose `takes` matches its bag. A run that no
pool takes gets no pool and is never claimed. Its pool and sort key are computed with the rest of
the item's wanted runs, from the pool's `order`, which is deployment code. The refresh loop computes
them in the live version's evaluator, even for an item pinned to a draft, and never inside a store
transaction, so the store's write lock is never held while deployment code runs.

A sort key is computed again only when the item's evaluation is stored again. An edit of the item
counts a change, which makes the item stale, so the claim skips its runs until the next stored
evaluation computes their keys from the edited fields.

A run's wanted time comes from the store: from the key's wanted run, or else from the key's newest
attempt claimed since its latest `retry` entry, which kept the time at the claim. So a key that
stays wanted across an edit or a claim keeps the time it was first wanted, and a failed attempt
never sends its run to the back of an oldest-first pool. A key with neither row, because an
evaluation stopped wanting it before its first claim or a person retried it, takes a new wanted time
when a later evaluation wants it again.

Sort keys compare element by element, with `null` last and a shorter key first. Two values of
different types sort `false`, `true`, numbers, then text. Two runs with equal keys go in the order
they were first wanted, then by item and key, so two claims over the same rows pick the same run.

## The claim

The claim walks the pools in the policy's order, and each pool's runs in ascending sort key. It
takes the first run of a fresh item that every limit counting the run has a free seat for. A run
that a full limit blocks leaves the runs behind it free, so one busy worker never holds up a pool.
The claim skips a pool whose back-off hasn't ended, as [Returns](#returns) says. When the claim
takes no run, it answers with the count of wanted runs and, for each full limit, the count of runs
it blocked.

The claim runs in one store transaction. It reads the wanted runs and the seats held, writes the
attempt as `starting` with a seat in each limit that counts it, removes the wanted run and adds 1 to
the item's change count. That change makes the item stale, so the item's other wanted runs wait for
its next evaluation. The claim writes `attempt.claimed` in the same transaction, so a claim that
rolls back leaves no fact. A limit's `max` comes from the policy at each claim, so a lower limit
applies to the next claim and never takes a seat back.

Pass the claim each run's worker plug-in and its version's plug-in settings. The claim writes that
plug-in's settings into the fact's `with.inputs`, its `RanWith.inputs`, under the plug-in's name, as
canonical JSON, so the fact records a pin such as the SDK worker's skills source. It writes nothing
there when the deployment sets none.

The store adapter's benchmark fails when a claim over a store of open items passes the budget in
[the dispatch design](../design/boxxy/dispatch.md#constraints). CI doesn't run it, so run
`bun run bench` after a change to the claim or to the tables it reads.

## Stored evaluations

The evaluation write stores an item's evaluation and replaces its wanted runs in one transaction,
only when the item's change count still matches the count the evaluation was computed at. When the
count moved, it writes nothing and answers `changed`, and the caller evaluates the item again. An
item whose verdict is `end` keeps no wanted run, even when its flow started one before it ended.
Each wanted run takes the display number after the newest attempt under its key, so a key wanted
again after a claim never reuses a number.

Each wanted run also keeps the item's type, whether the item is a try, and the hash, worker,
function and inputs of the run's recipe, which the caller passes by recipe name, because
`attempt.claimed` holds them beside the run.

`collectRecipeRanWith` gives them for a version: the recipe's hash covers its worker, function,
settings and rules, and each input is the content hash of a deployment file the recipe's settings
name. The claim takes the flow from the stored evaluation.

## Attempts

The attempt tick moves one open attempt on by one call to its worker: it starts a `starting`
attempt, and reads any other. Run one tick at a time for each attempt, and pass in what the store
can't give: the start request built from the version the attempt was claimed under, the recipe's
timeout, and the parse of a `done` value with that version's outcome schema. `buildStartRequest`
builds the start request from that version's recipe, its deployment files and the item. Also pass
the worker's plug-in and that version's plug-in settings, as for [the claim](#the-claim), and the
tick sets the start request's `pluginSettings` from them, or to null.

Each worker call happens outside any store transaction, and each write after it runs in its own
transaction that reads the attempt again. So a slow worker never holds the store's write lock, and a
tick never writes over an attempt that settled while it waited.

An attempt is open while it is `starting`, `reconciling`, `running` or `closing`, and settles or
returns only from an open state, so a settled attempt never writes a second history entry. Read each
state's meaning in the dispatch module's attempt state type, and the moves a tick may write in its
move table.

A worker call can fail with no answer, so a worker must make every call safe to send twice. A start
with an unknown answer leaves the attempt `reconciling`. Until the recipe's timeout, counted from
the claim, the tick sends the start again under the same attempt id, whatever the worker reports. A
worker that took the first start sends back its first answer, with the session and what the worker
recorded, so an attempt that already finished still gets its `attempt.started` before it ends. Past
the timeout, the tick stops a `reconciling` attempt that the worker reports going or has no trace
of, and settles it as timed out. A finished one ends with what the worker reported, and gets no
`attempt.started`. The value of a `done` reading is parsed outside any transaction, because the
parse runs deployment code. A value the schema refuses settles the attempt as `failed`.

The tick writes `attempt.started` when the worker answers a start. Each settle writes the attempt's
history entry and `attempt.settled`, frees its seats and adds 1 to the item's change count, in one
transaction, so the next evaluation sees the result and the seats go to the next claim at once. A
reading's usage replaces the stored usage unless its token total is lower or it is `unavailable`, so
a reading that can't see the usage never erases a known one, a known zero included. When an attempt
settles with no reading, such as when its start was refused, its `attempt.settled` holds an
`unavailable` usage, because nobody measured its usage.

## Returns

A start refused for `capacity` or `host-unavailable`, a `usage-limit` reading and a `gone` reading
from a running attempt each return the attempt. A return frees the seats, adds 1 to the item's
change count and writes `attempt.returned`, and writes no history entry. So the next evaluation
wants the run again, unless the key's return count reached the recipe's `returnedMax`, and spends
none of the recipe's `attempts` on it. Pass the evaluation the store's return counts, which count
each key's attempts returned since its latest `retry` entry, whenever the attempt was claimed.

A return for `capacity`, `host-unavailable` or `usage-limit` backs the attempt's pool off: the claim
takes nothing from it for a time that doubles with each return in a row, up to the cap in
[the dispatch design](../design/boxxy/dispatch.md#constraints). The back-off is per pool, so a full
host slows only the pools that send work to it. The next attempt in the pool that settles, as
anything but `cancelled`, clears the back-off. A start doesn't clear it, because an attempt that
starts can still reach the usage limit. A lost session backs nothing off, because it is no sign that
the host is full.

## Cancels and retries

A cancel writes the `cancel` entry, removes the key's wanted run and writes `run.cancelled`, in one
transaction. The fact's `by` names who cancelled:

- `person`: a person's `run.cancel`;
- `flow`: the item's flow;
- `item-ended`: the item's end;
- `draft-expired`: the draft that a try item runs on expired; the item stays open and holds with
  `draft expired`.

At its next tick, an attempt going under the key is stopped through the worker and settled as
`cancelled`. When a cancel and a result race, the first to commit stands: once the `cancel` entry
commits, the attempt settles as `cancelled` whatever the worker reports next. A `starting` attempt
whose key was cancelled is stopped through the worker too, because its start may have reached the
worker before the store recorded the answer.

A person's retry writes one `retry` entry, removes the key's wanted run and writes `run.retried`, in
one transaction. The engine counts a key's attempts from that entry, and the store counts the key's
returns from it too, so a retry gives the key a fresh budget of both. A key wanted again after the
retry takes a new wanted time, even when it was queued at the retry.

`cancelRun` and `retryRun` check a person's call in the transaction that writes it, from the item's
own runs and attempts. A cancel needs a wanted run or an attempt going under the key. A cancel of an
attempt that an earlier cancel stops answers `cancelled` and writes nothing. A retry needs a key
that the item's stored verdict holds on as used up. The verdict stays until the next refresh, so a
retry of a key whose newest attempt or retry entry is a `retry`, with no attempt returned since,
answers `not-used-up`. A retry answers `run-not-found` for a key the item never ran, wanted,
cancelled or returned. Each answers `not-found` or `ended` for an item the store doesn't hold or
that has ended.

## The outbox

Every fact dispatch writes goes into the outbox inside the transaction of the change it records, and
each fact type has one function that writes it. A tick writes `attempt.started`, `attempt.returned`
or `attempt.settled` only after it reads the attempt again in that transaction and finds the move
still open. So an attempt gets at most one `attempt.started`, and one `attempt.returned` or one
`attempt.settled` after its `attempt.claimed`, never both. An attempt gets no `attempt.started` when
the worker refused its start, or when its start answer stayed unknown past the timeout. The SQLite
adapter rolls back a transaction that writes a history entry whose fact isn't in its outbox, and
lets each fact back one entry at most. It makes these exceptions:

- A `filed-item-ended` entry needs no fact of its own, only a filed item that has ended.
- A [copy](./server.md#copies) writes no fact for an entry it copies. The copied entry shares the
  past entry's fact, so that fact backs one entry in the past item and one in each copy.

The store gives each fact its `sequence` as it writes it. The sequence rises by one per fact with no
gap, because a write that rolls back takes its number back with it, and the store never hands a
number out twice, even once the outbox is empty. The store also turns the fact's time into text,
since dispatch keeps times in milliseconds.

The sender keeps one cursor per sink and one per reporter, under the reader's name, and calls each
of them outside any store transaction, so a slow sink never holds the write lock. Run one sender at
a time for each reader. A reader with no cursor starts at the oldest fact the outbox holds. Nothing
deletes a fact from the outbox yet.

A sink gets the facts after its cursor in batches, in sequence order. Its cursor moves to the end of
a batch only when the sink answers `stored`. When the sink answers `retry`, the cursor stays where
it was and records where the batch ended. So the sink gets the same batch again, with no fact
written since added to it and none taken out, even when the batch size drops. A `refused-batch` or
`refused-sink` answer leaves the cursor where it was, and the sender answers `stopped` with the
batch's first sequence and the reason. The sender keeps no memory of the stop, so a later call sends
the refused batch again. When the sender answers `stopped`, send that sink nothing more until the
server starts again.

A reporter gets one delivery at a time: a `report.sent` fact that names it, or an `item.held` or
`item.ended` fact that the item's flow binds to it. Pass every binding of the fact to that reporter,
each with its settings and the item's type, from the version the item runs on.
`collectDeliveryBindings` reads them from that version's manifest. The reporter gets the fact once
for each binding. A fact about a try reaches no reporter.

The reporter's cursor passes each fact whose deliveries the reporter took, and each fact bound to no
one. When the reporter answers `retry` to any delivery of a fact, the cursor stays before that fact,
so the next call delivers the fact again under every binding, including the ones the reporter
already took. A `refused` answer leaves the cursor before the fact, and the sender answers `stopped`
with the fact's sequence and the reason. When the sender answers `stopped`, send that reporter
nothing more until the server starts again.

## The history

The store keeps each item's history as entries numbered from 1. An `attempt` entry lands when the
attempt settles, long after its claim, so the claim keeps the item's newest history number on the
attempt. A key's history at its first claim holds the entries up to that claim, and a copy of the
item starts from it when a try runs that key again. A `cancel` entry counts against an attempt only
when its number is past the one the attempt kept at its claim.

## The store

The store port runs each piece of work in one write transaction that commits when the work resolves
and rolls back when it rejects. Every other call of the port runs inside such a transaction, so a
read and the write it decides happen under one lock.

The SQLite adapter opens each transaction with `BEGIN IMMEDIATE`, which takes the write lock before
the first read. A deferred transaction would read, then fail on a lock another writer took in
between. The adapter's migrations create the items, the stored evaluations, the wanted runs, the
attempts, the seats, the history, the pools' back-offs, the outbox and its readers' cursors. A field
bag, a sort key, an input, a usage, a fact and each part of a stored evaluation sit in their columns
as JSON text. Every time in a column is in milliseconds since the epoch. An `attempt` history entry
takes its recipe, version, number and input from the attempt it names, so the store keeps each of
them once.

After you change a migration, run `bun run generate` in the adapter to write its table types from
the migrations. A test fails while the committed types differ from the migrations.
