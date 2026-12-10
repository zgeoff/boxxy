# Dispatch

Dispatch decides which wanted run starts next, runs each claimed attempt through its worker, and
writes the result into the item's history. The claim reads the wanted runs and seats from the store,
and the live version's limits and pools from the policy. Each wanted run arrives with its pool and
its sort key, computed when the item's evaluation was stored. So the claim runs no flow and no
deployment code, and its cost grows with the count of wanted runs, not of open items. The dispatch
module `@boxxy/dispatch` holds the claim, the attempt's moves, cancels and retries, the store port
and the write of a stored evaluation. The SQLite adapter `@boxxy/store-sqlite` implements the port.

```mermaid
flowchart LR
  evaluation[an item's evaluation] -->|"wanted starts"| collect[the wanted runs, with pool and sort key]
  collect --> write[the evaluation write]
  write -->|"evaluation, wanted runs"| store[(store)]
  store -->|"wanted runs, seats"| claim[the claim]
  policy[limits, pools] --> claim
  claim -->|"attempt, seats, change"| store
  store -->|"open attempts"| tick[the attempt tick]
  tick <-->|"start, read, stop"| worker
  tick -->|"history entry, freed seats, change"| store
  person -->|"retry, cancel"| store
```

A wanted run is one start the item's flow asked for that no attempt has taken yet. A seat is one
place in a limit: a claimed attempt holds one in each limit that counts it. An item's change count
goes up by 1 for each cause that can change its evaluation, such as its filing, an edit or a claim,
as [the engine design](../design/boxxy/engine.md#constraints) lists. An item is stale while its
change count has moved past the count its stored evaluation was computed at.

A worker runs an attempt for boxxy, such as an agent session host, and dispatch reaches it through
the worker port, which the model lib declares with its start request, its readings and the promises
each call keeps. A return ends an attempt through no fault of the work, such as a full host or a
lost session: the attempt keeps its number, writes no history entry, and the run waits again.

Read [the kit](./kit.md#limits-and-pools) for what a deployment writes for a limit and a pool, and
[the engine](./engine.md#results-and-attempts) for how the history and the return counts spend a
recipe's budgets. Dispatch writes no fact yet, and never asks a worker to forget an item's attempts,
so read both in [the dispatch design](../design/boxxy/dispatch.md#constraints).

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
The claim skips a pool whose back-off hasn't ended, as [Returns](#returns) says. When the claim
takes no run, it answers with the count of wanted runs and, for each full limit, the count of runs
it blocked.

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

## Attempts

The attempt tick moves one open attempt on by one call to its worker: it starts a `starting`
attempt, and reads any other. The caller runs one tick at a time for each attempt, and passes in
what the store can't give: the start request built from the version the attempt was claimed under,
the recipe's timeout, and the parse of a `done` value with that version's outcome schema. Each
worker call happens outside any store transaction, and each write after it runs in its own
transaction that reads the attempt again. So a slow worker never holds the store's write lock, and a
tick never writes over an attempt that settled while it waited.

An attempt moves through these states, and settles or returns only from an open one:

| State         | Meaning                                                                |
| ------------- | ---------------------------------------------------------------------- |
| `starting`    | the claim wrote the attempt, and the worker has not answered the start |
| `reconciling` | the start's answer is unknown, so the next tick reads the worker       |
| `running`     | the worker reports the attempt going                                   |
| `closing`     | the worker reported a result, and the tick is parsing its value        |
| `succeeded`   | settled with an outcome                                                |
| `failed`      | settled as failed or timed out                                         |
| `returned`    | the run waits again, and the attempt spends nothing                    |
| `cancelled`   | settled after a `cancel` entry under its key                           |

A worker call can fail with no answer, so every call is safe to send twice. A start with an unknown
answer leaves the attempt `reconciling`. When the worker then has no trace of it, the tick sends the
start again under the same attempt id, and a worker that took the first start answers with its first
answer. The value of a `done` reading is parsed outside any transaction, because the parse runs
deployment code. A value the schema refuses settles the attempt as `failed`.

Each settle writes the attempt's history entry, frees its seats and adds 1 to the item's change
count, in one transaction, so the next evaluation sees the result and the seats go to the next claim
at once. A reading's usage replaces the stored usage unless its token total is lower, and
`unavailable` counts as no tokens, so a reading that can't see the usage never erases one that
could.

## Returns

A start refused for `capacity` or `host-unavailable`, a `usage-limit` reading and a `gone` reading
from a running attempt each return the attempt. A return frees the seats and adds 1 to the item's
change count, and writes no history entry. So the next evaluation wants the run again, and spends
none of the recipe's `attempts` on it, unless the key's return count reached the recipe's
`returnedMax`. Pass the evaluation the store's return counts, which count each key's returned
attempts claimed since its latest `retry` entry.

A return for `capacity`, `host-unavailable` or `usage-limit` backs the attempt's pool off: the claim
takes nothing from it for a time that doubles with each return in a row, up to a cap, as
[the dispatch design](../design/boxxy/dispatch.md#constraints) sets. The back-off is per pool, so a
full host slows only the pools that send work to it. The next start in the pool clears the back-off.
A lost session backs nothing off, because it says nothing about the host's room for the next one.

## Cancels and retries

A cancel writes the `cancel` entry and removes the key's wanted run in one transaction. An attempt
going under the key learns of it at its next tick, which stops it through the worker and settles it
as `cancelled`. The store's order decides between a cancel and a result: a settle that commits first
stands, and once the `cancel` entry commits, the attempt settles as `cancelled` whatever the worker
reports next. A `starting` attempt whose key was cancelled settles with no start.

A person's retry writes one `retry` entry. The engine counts a key's attempts from that entry, and
the store counts the key's returns from it too, so a retry gives the key a fresh budget of both.

## The history

The store keeps each item's history as entries numbered from 1. An `attempt` entry lands when the
attempt settles, long after its claim, so the claim keeps the item's newest history number on the
attempt. The history cut of a key holds the entries up to the first claim under it, which is the
history a copy of the item starts from when a try runs that key again. A `cancel` entry counts
against an attempt only when its number is past the one the attempt kept at its claim.

## The store

The store port runs each piece of work in one write transaction that commits when the work resolves
and rolls back when it rejects. Every other call of the port runs inside such a transaction, so a
read and the write it decides happen under one lock.

The SQLite adapter opens each transaction with `BEGIN IMMEDIATE`, which takes the write lock before
the first read. A deferred transaction would read, then fail on a lock another writer took in
between. The adapter's migrations create the stored evaluations, the wanted runs, the attempts, the
seats, the history and the pools' back-offs. A field bag, a sort key, an input, a usage and each
part of a stored evaluation sit in their columns as JSON text, and every time is in milliseconds
since the epoch. An `attempt` history entry takes its recipe, version, number and input from the
attempt it names, so the store keeps each of them once.

After you change a migration, run `bun run generate` in the adapter to write its table types from
the migrations. A test fails while the committed types differ from the migrations.
