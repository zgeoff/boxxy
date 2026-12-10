# Dispatch

Dispatch decides which wanted run starts next. The claim reads the wanted runs and seats from the
store, and the live version's limits and pools from the policy. Each wanted run arrives with its
pool and its sort key, computed when the item's evaluation was stored. So the claim runs no flow and
no deployment code, and its cost grows with the count of wanted runs, not of open items. The
dispatch module `@boxxy/dispatch` holds the claim, the store port and the write of a stored
evaluation. The SQLite adapter `@boxxy/store-sqlite` implements the port.

```mermaid
flowchart LR
  evaluation[an item's evaluation] -->|"wanted starts"| collect[the wanted runs, with pool and sort key]
  collect --> write[the evaluation write]
  write -->|"evaluation, wanted runs"| store[(store)]
  store -->|"wanted runs, seats"| claim[the claim]
  policy[limits, pools] --> claim
  claim -->|"attempt, seats, change"| store
```

A wanted run is one start the item's flow asked for that no attempt has taken yet. A seat is one
place in a limit: a claimed attempt holds one in each limit that counts it. An item's change count
goes up by 1 for each cause that can change its evaluation, such as its filing, an edit or a claim,
as [the engine design](../design/boxxy/engine.md#constraints) lists. An item is stale while its
change count has moved past the count its stored evaluation was computed at.

Read [the kit](./kit.md#limits-and-pools) for what a deployment writes for a limit and a pool. The
worker port, an attempt's states, cancels and the facts dispatch writes aren't built yet, so read
them in [the dispatch design](../design/boxxy/dispatch.md).

## The field bag

A limit and a pool match a run on its field bag: the item's text, number and boolean fields as text,
then the fields the flow passed to the start, then `type`, `step`, `recipe`, `worker` and `version`.
A later field wins over an earlier one, so an item field named `step` never changes which pool takes
the run. A match names kit objects, and the bag holds their names, so two steps with one name match
as one step. A match on an item field compares the bag's text with the match value as text, so
`urgent: true` matches the text `true`.

## Pools and sort keys

A run sits in the first pool, in the policy's order, whose `takes` matches its bag. A run that no
pool takes gets no pool and is never claimed. Its pool and sort key are computed with the rest of
the item's wanted runs, from the pool's `order`, which is deployment code. Call that computation
where the evaluation runs, never inside a store transaction, so the store's write lock is never held
while deployment code runs.

A sort key is computed again only when the item's evaluation is stored again. An edit of the item
counts a change, which makes the item stale, so the claim skips its runs until the next stored
evaluation computes their keys from the edited fields.

A run's wanted time comes from the store: from the key's wanted run, or else from the key's newest
attempt, which kept the time at the claim. So a key that stays wanted across an edit or a claim
keeps the time it was first wanted, and a failed attempt never sends its run to the back of an
oldest-first pool. A key that an evaluation stops wanting before its first claim has neither row, so
when a later evaluation wants the key again, it takes the new time.

Sort keys compare element by element, with `null` last and a shorter key first. Two values of
different types sort `false`, `true`, numbers, then text. Two runs with equal keys go in the order
they were first wanted, then by item and key, so two claims over the same rows pick the same run.

## The claim

The claim walks the pools in the policy's order, and each pool's runs in ascending sort key. It
takes the first run of a fresh item that every limit counting the run has a free seat for. A run
that a full limit blocks leaves the runs behind it free, so one busy worker never holds up a pool.
When the claim takes no run, it answers with the count of wanted runs and, for each full limit, the
count of runs it blocked.

The claim runs in one store transaction. It reads the wanted runs and the seats held, writes the
attempt as `starting` with a seat in each limit that counts it, removes the wanted run and adds 1 to
the item's change count. That change makes the item stale, so the item's other wanted runs wait for
its next evaluation. The claim writes no fact yet. A limit's `max` comes from the policy at each
claim, so a lower limit applies to the next claim and never takes a seat back.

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

## The store

The store port runs each piece of work in one write transaction that commits when the work resolves
and rolls back when it rejects. Every other call of the port runs inside such a transaction, so a
read and the write it decides happen under one lock.

The SQLite adapter opens each transaction with `BEGIN IMMEDIATE`, which takes the write lock before
the first read. A deferred transaction would read, then fail on a lock another writer took in
between. The adapter's migrations create the stored evaluations, the wanted runs, the attempts and
the seats. A field bag, a sort key, an input and each part of a stored evaluation sit in their
columns as JSON text, and every time is in milliseconds since the epoch.

After you change a migration, run `bun run generate` in the adapter to write its table types from
the migrations. A test fails while the committed types differ from the migrations.
