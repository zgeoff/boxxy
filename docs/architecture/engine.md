# The engine

The engine turns an item's history into what the item wants next. `evaluate`, in the engine lib
`@boxxy/engine`, runs the item's flow from the top, and each run the flow starts resolves from the
history entries under the run's key. A flow is deterministic, so a replay against the same history
makes the same calls and returns the same evaluation: the runs the item wants, a verdict, the keys
the flow read, and the messages it awaits. The lib is pure: it reads no store, clock or environment,
and its caller passes in the item, the history, the keys with work still going, each key's count of
returned attempts, and a function that drains the microtask queue. The lib's `route` picks the flow
an item runs when it is filed.

A key names one effect for the life of an item, such as `draft/1` for one run of the `draft` step. A
kept result is the value of the newest attempt under a key that ended with an outcome the recipe
doesn't retry. An intent is one thing the flow asked for: a run to start, a cancel, an item to file,
or a report to send.

Read [flows](../design/boxxy/flows.md) for what a flow author writes, and [the kit](./kit.md) for
its types. The history entry type is in the model lib, beside [the facts](./facts.md). The explorer
is still in [the engine design](../design/boxxy/engine.md#the-explorer).

## The replay

`evaluate` calls the flow's `run` once, then awaits the drain its caller passes in, and collects
every intent the flow recorded by then, whether or not the flow awaited it. Pass a drain that runs
every queued microtask and every microtask those queue. A drain of a fixed count of ticks misses a
flow that awaits a deep chain of its own async helpers, and the item then waits on runs it never
asked for.

Each handle is a plain promise with the run's methods added. A handle whose key holds a kept result
resolves with it, and any other handle stays pending for the rest of the evaluation. When the flow
is still pending after the drain and no handle or message is pending, the flow awaits a promise the
engine doesn't own, and the evaluation faults with `foreign-await`. A bare promise awaited beside a
pending handle goes unseen, because telling an awaited promise from an ignored one needs a `then`
override, which the repo's lint refuses.

A callback the flow chains on a handle without awaiting it can throw during the drain. Nothing in
the lib handles that rejection, so catch it in the process that calls `evaluate`, as
[the evaluator](./versions.md#the-evaluator) does.

## Keys and effects

A key belongs to one effect for the life of an item: `step <name>`, `filing` or `report <name>`.
Before it records a start, a filing or a report, the engine checks the effect against the effect of
the key's first history entry, against the effect in `going`, and against what the same evaluation
already asked for under the key. A mismatch with any of them is a `key-reused` fault. A person's
retry sets aside the key's results, its cancel and its spent attempts, and never unbinds the effect,
so a flow can't reuse an old key for new work.

A second start of a key in one evaluation returns the first handle, so it records one intent with
the first call's input.

## Results and attempts

The engine counts a key's attempts from its latest `retry` entry. An attempt that ended `done` with
an outcome outside the recipe's `again` gives the kept result, and every other attempt spends one of
the recipe's `attempts`. A key whose spent attempts reach the budget is used up. A returned attempt
writes no history entry, so pass `evaluate` each key's count of returns since its latest `retry`
entry. A key whose count reaches the recipe's `returnedMax` is used up too.

The engine records a start intent for a key in any state but `done` and `cancelled`, and only a
`wanted` start gets a wanted run. Only a start it records checks its input, so a kept result stands
whatever input the flow computes now. A start that names `continues` on a worker that can't continue
a session faults with `cannot-continue`. A start faults with `continues-unknown` when no history
entry, `going` claim or earlier start in the evaluation binds its continued key to the same step. A
going run counts, so a flow can continue a session before its first attempt settles.

`cancel()` records a cancel intent once, after every start intent, and only for a key with no kept
result and no `cancel` entry.

## Filings

`items.file` records a `file` intent with the item type, title, body and fields the flow gave, under
the key the flow gave. The engine sees no try, so it writes unscoped filing keys. The engine checks
neither the item type nor the fields. The refresh loop checks both, and scopes a try item's filing
keys to the try, as the [engine design](../design/boxxy/engine.md#constraints) says.

The engine records the `file` intent on every evaluation until the history holds a
`filed-item-ended` entry under the key, so each stored evaluation lists every filing still open.
Until that entry, the handle stays pending and its `state()` is `going`. With it, the handle
resolves with the entry's reason and value, its `state()` is `done`, and `first` reads the entry's
sequence. `cancel()` on a filed item changes nothing.

## Reports and messages

`reports.<name>.send` copies the value, parses the copy with the report's schema, and records a
`report` intent with the parsed value, in the order of the flow's calls. The parse is asynchronous,
so a schema with an async refinement works, and `evaluate` waits for each parse after the drain. A
value the schema refuses is a `report-refused` fault. A send records nothing under a key whose
history holds a `report` entry, and a second send under one key in one evaluation records nothing
more.

`messages.next(name)` counts its calls for each name in one evaluation. The nth call resolves with a
copy of the value and the sender, `by`, of the nth `message` entry of that name, and stays pending
while the history holds fewer. Each name with a pending call goes in `awaits`, and a pending call
keeps the evaluation from a `foreign-await` fault, as a pending handle does.

## Routing

`route` parses an item's fields with its item type's schema, takes the item type's constant `flow`
or calls its `route` with the key, title and parsed fields, then parses the fields with that flow's
`input`. It returns the flow's name, `fields-refused` when either schema refuses the fields, or
`threw` when the route throws or returns no flow. `route` is synchronous, so a schema with an async
refinement throws, and the result is `threw`. The [engine design](../design/boxxy/engine.md#routing)
says what the server does with the result.

## Racing

The kit's `first` resolves with the member whose result landed first in the history. Every handle
with a result resolves at once in a replay, so `Promise.race` would pick by position in the array.
The engine marks each handle that holds a result with the sequence of the history entry that gave
it, under the registered symbol `Symbol.for('boxxy.run.landed-at')`, and `first` reads the mark.
Keep the symbol's name the same in the kit and the engine: with another name, `first` sees no result
and stays pending. When no member holds a result, `first` stays pending too, and the members'
pending handles keep the evaluation from a `foreign-await` fault.

## Verdicts

A `close` entry ends the item with its reason, and the engine doesn't call the flow. Fields that the
item type's schema or the flow's `input` refuses are a `fields-refused` fault, and the engine
doesn't call the flow either.

An evaluation with any fault holds with the reason `flow fault` and gives no intents, so a fault
costs its own item and no other. It still lists the messages the flow awaits in `awaits`. A `hold`
or `end` the flow returns is the verdict, and a hold keeps the runs the flow started wanted. A flow
that returns nothing, or is still pending on a handle, is `waiting`. When nothing it started can
still settle, no item it filed is open, and it awaits no message, it holds instead: on the first
used-up key in intent order, with the reason `attempts used up` when its attempts reached the budget
and `returns used up` when only its returns did, or with `nothing to wait for` and no key.
