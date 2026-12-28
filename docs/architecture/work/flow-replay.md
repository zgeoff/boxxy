# Flow replay

Boxxy chooses a flow when it files a work item and stores that choice on the item. It runs the flow
from the beginning with the current item and its recorded history, so it can reuse an earlier
attempt's result for the same request on the next replay. Replay returns a verdict and intents for
refresh to apply. Refresh commits them together after checking that the item still needs the
evaluation it just ran.

```mermaid
flowchart TD
    Filing["Filing selects a flow"] --> Snapshot["Refresh reads the item and history"]
    Snapshot --> Replay["Replay returns a verdict and intents"]
    Replay --> Commit["Refresh checks and commits the result"]
    Commit -->|Refresh checks for more changes| Snapshot
    Commit -->|Fresh wanted runs| Dispatch["Dispatch can claim runs"]
    Dispatch -->|Attempt changes| Snapshot
```

Read the verdict to see whether the item waits, holds or ends. Refresh uses intents to queue or
cancel a run, file an item or record a report. A run is a keyed request for a step. An attempt is
one claim of that request, which dispatch can settle or return.

See [Deployment versions](../deployment/versions.md) for which versions the server can evaluate. See
[Scheduling](./scheduling.md) for how live policy places and orders wanted runs. See
[Attempts](./attempts.md) for what happens after a claim. See [Tries](./tries.md) for items pinned
to drafts and how they replay copied history.

## The filed flow

During filing, use the flow named in the item type or pick one from the item's key, title and parsed
fields. An item has one body, its top-level `body`, so routing first refuses fields that hold a
`body` key, whatever the item type's schema allows, with an issue that names the top-level `body`.
Then check the fields against the item type, then against the chosen flow's input. These checks run
synchronously during filing. Keep the submitted fields in storage so replay can parse them under the
version it runs. During replay, the schema checks can await refinements. For `item.file` and
`try.file`, a refused `body` key or a failed schema check returns `fields_refused`. A try that
copies a past item whose stored fields hold a `body` key returns `fields_refused` before routing,
with a message that asks for a fresh try with the text in the top-level `body`, which `boxxy try`
takes as `--body`. `item.edit` refuses new fields with a `body` key the same way, before the item
type's schema parses them. A flow's filing of a new item whose fields hold a `body` key fails
routing, so refresh holds the filing item with a `filing-refused` fault and files nothing.
`item.why` returns that fault in `faults`, with a message that names the filing's key and its issue.
A missing item type, route result with the wrong shape or failed evaluator also stops filing before
the item and its `item.filed` fact can commit.

`item.file` checks the item type against the live version's manifest before it routes, and refuses a
name the manifest lacks with `item_type_unknown`, whose next step is `item.types`. `item.types`
returns the live version's hash and each of its item types, with the flow it runs, or null for an
item type with a route, and the JSON Schema of its fields. It reads the manifest only and never
calls the evaluator, so a flow that a route picks can still refuse fields that the listed schema
takes. Before the first put, it fails as a new filing does.

A caller's own write refuses each top-level field that the item type's schema would drop, as a
`z.object` drops a key outside its shape. `item.file`, `item.edit` and a `try.file` that files a new
item each refuse such fields with `fields_refused`, one issue per field, such as
`fields.owner: the item type has no field owner`, once the fields hold no `body` key, which the
`body` check refuses first. When the field is `title`, the issue adds that the call takes it beside
`fields`. A schema that keeps or refuses unknown keys, such as a `z.looseObject` or a
`z.strictObject`, decides for itself. A try's copy of a past item, a flow's filing of a child item,
a filing from an [item source](item-sources.md), and replay never check for a dropped field, so an
item stored with one keeps running, and the field's value never reaches the flow. To match the
refusal, the manifest closes the root of an item type's fields JSON Schema with
`additionalProperties: false` when the schema drops unknown keys, unless the root is a `$ref` or the
JSON Schema refers to its own root. Each nested object keeps what its own schema says.

The server sends a route that passes the
[evaluator's time limit](../deployment/evaluator-isolation.md#evaluator-failures) again, because a
loaded host can time out a route that has nothing wrong with it. A filing stops sending once its
evaluator requests have timed out 3 times in all, so the retries add at most 2 sends to one filing,
however many requests a copy sends. A route that still times out, or fails in any way other than a
schema refusal, refuses the filing with `BAD_REQUEST` and a one-line message that describes the
fault, such as `the route passed the 100 ms limit`. `item.file`, a try filing and a copy filing all
route this way.

A source's filing goes through the same route and the same write of `item.filed`, with
`filedBy: { by: 'source', source }`, and the item then follows the live version like one a person
files. A route that loses its evaluator refuses the filing with an `evaluator-lost` fault, where a
route that throws refuses it with `threw`. See [item sources](./item-sources.md).

When a caller passes a key that's already in use to `item.file`, the server returns `filed: false`
before routing, even without a live version, unless the fields hold a `body` key, which it refuses
first. `try.file` of a new item also refuses a `body` key before it needs a live version. The item
type check comes after that answer, so a repeat that names another item type still gets
`filed: false`. A new key requires a live version. Check the key again in the filing transaction so
two callers cannot create separate items under it while routing runs outside the transaction.

An edit can change the inputs to the stored flow. For items on live, Boxxy can replay the flow with
different code when it runs a new live version. Preserve the stored choice across both changes. If
the version lacks the flow or item type, or its schemas refuse the stored fields, replay holds with
a fault. Refresh skips a pinned item whose version is unavailable.

## Keys and recorded results

Replay starts with the current item, ordered history, open attempts and filings, and each key's
count of lost attempts with the reason of its newest return. Keep a key tied to the same step name,
filing or named report across history, open attempts and filings, and calls in the same evaluation.
If the flow reuses a key for a different effect, replay faults with `key-reused`. If the flow
repeats a start for the same step and key within one evaluation, replay returns the first handle.
The flow reads the result through that promise.

On replay, clear attempts and cancellation before the latest retry from the run's state. Count lost
attempts toward the run's `returnedMax` from that retry. Keep the recorded effect for the key.
Replay returns the newest completed result since that retry whose outcome the recipe keeps. Replay
reuses that result even if the flow computes different input. For a run that still needs a result
and has not been cancelled, replay checks the step input and refuses a continuation unless the
worker supports it and the target key is already in use for another run of the same step. The kit's
race helper picks the available result that landed first in history, so promise scheduling cannot
change the winner on replay.

A flow declares each message it receives as an object, or as a `z.discriminatedUnion` or `z.union`
of objects. Narrow a union's value on its discriminator.

The owner can send a message through `item.send` to an open item. The server checks the stored
flow's message contract and rejects an unknown name, a value that fails parsing, or a parsed value
that cannot be stored as JSON. A value fails a union when no branch parses it. The server checks
that the item is still open when it records the message, so it refuses the send if the item closes
during validation. Replay reads messages of a given name in history order, with the sender and
parsed value. The flow waits on the next read if history has no further message with that name. Keep
the reads local to the evaluation so replay reads the same stream from the beginning.

To answer a flow, call `item.why` first. Its `awaits` lists each message the open item awaits, with
these parts:

- `message`: the name to pass to `item.send`;
- `schema`: the JSON Schema of the value `item.send` takes, in input mode, so a field with a default
  is optional. The server takes it from the version that `item.send` parses under: the live version
  for a live item, or the item's pinned version. It is null when that version receives no such
  message: the server no longer keeps the version, or a new live version dropped the message before
  the next refresh;
- `report`: the item's newest report before the wait began, by the rule that `item.watch` uses
  below, or null when the item sent none. The report can ask about a message other than this one,
  because the store keeps reports by item.

An ended item awaits no message. When the schema refuses a value, `item.send`'s refusal ends with
the schema. The server never parses a string value as JSON, because a string value would then have
two meanings for a message whose schema takes a string.

## Watching the items that await a message

To see which items wait on a message, call `item.watch` with `awaiting: true`. At the end of each
dispatch pass, the server reads each pair of an open item and a message name that the item's stored
evaluation awaits, with the newest report the item sent before the wait began. A new watcher first
gets a `waiting` event for each pair in the last read. The server then keeps, for each watcher, the
set of pairs it has sent. After each read, it sends the watcher a `stopped` event for each pair that
left that set, and a `waiting` event for each pair that joined it. So a watcher sees a change at the
end of the pass that refreshed the item. A wait that starts and ends between two reads, or between
two of a slow watcher's reads, sends no event. The server keeps no queue of events, so a slow
watcher costs no more memory than its set.

A watcher that connects after an item's wait ended, but before the next read, gets `waiting` for the
pair and then `stopped` at that read. See
[access control](../system/access-control.md#streamed-calls) for how a streamed call passes the
middleware.

A report the flow sends later in the same wait never replaces a pair's report, because the watcher
needs what the flow asked for before it waited. When a later evaluation still awaits the message,
the store records the newest fact sequence before that evaluation, and reads the report up to it, so
the report stays the same after a restart. The store also records where each wait began. When the
item received a message of that name after that point, the flow read it, so a later wait on the same
name is a new wait, and its report is the newest one again. A draft's expiry writes its hold without
running the flow, so it keeps each wait and its report, even after a message the flow never read.
The server counts a pair with another report as a new wait, and sends `stopped` and then `waiting`
with the new report.

The server keeps the last read in memory. It reads the store once before it serves any call, so a
watcher that connects after a restart gets each wait the store holds, and a `stopped` event at the
first pass for each wait that ended. Stopping the server ends each watch.

## Watching the items that end

To hear about items that end, call `item.watch` with `ended: true`. Each event is
`{ kind: 'ended', item, type, reason, sequence }`, where `sequence` is the record sequence of the
item's `item.ended` fact. The server sends no event for a try item. Pass `since: N` to first get
each ending after sequence N, in sequence order, then each new one. Without `since`, a watcher gets
only the endings the record gains after the call answers. A caller that keeps the last sequence it
handled and passes it as `since` on its next start misses no ending and sees none twice. The server
reads the record on its own loop, at the dispatch interval, so an event can come one interval after
the end, and it keeps no queue per watcher: a watcher holds only the sequence it has read through.
Stopping the server ends each watch. Set exactly one of `awaiting` and `ended`; `since` goes with
`ended`.

To read what an ended item ended with, call `item.get` with `result: true`. The output then holds
`result`: the end reason and the value the flow ended with (null when it gave none), or null for a
live item. Without `result`, the output has no `result` key, because the value can be large.

## Verdicts and intents

`item.close` ends the item in the same transaction that records the close. If replay sees a close
entry in its history, it returns that end before running the flow. An explicit hold names the key a
person may [retry](./attempts.md#cancellation-and-retry) when the flow passes one, and can still
leave wanted runs. If filing checks pass, refresh applies an explicit end with its other valid
intents and no wanted runs. Exclude the starts covered by cancel intents from the wanted set.
Without an explicit verdict, replay waits if it sees a wanted or going start, an open filing request
or a pending message read. When nothing is left to wait for, replay holds and includes the first
exhausted run key in the verdict if there is one.

If replay refuses an input, finds a conflicting key, gives a value that JSON can't hold or otherwise
faults, discard all intents and hold the item with reason `flow fault`. A timeout holds the item
only once it repeats, as the next paragraph says. The engine also faults if the flow stays pending
after its promises have had a chance to settle and the flow has no pending handle or message read.
Keep the keys the flow read and the names it waited on even when replay faults. Refresh can also
hold without applying intents when child filing or live placement fails, or when a copied item would
need a session that belongs to the original.

Refresh retries an evaluation in which an evaluator request passed its time limit. Three requests
count: the flow replay (`evaluate`), a child's filing route (`route`) and the live placement
(`order`). An evaluation can pass the limit on a loaded machine with nothing wrong in its flow.
Refresh writes nothing for it, so the item stays stale and the next dispatch pass evaluates it again
with no one acting on it. Refresh counts each item's timed-out evaluations in a row, whichever
request timed out. When the count reaches `maxEvaluatorTimeouts` in
`modules/dispatch/src/constants.ts`, refresh stores the last evaluation's hold with reason
`flow fault`, so a flow that times out every time still ends held and an owner sees it. An
evaluation that finishes in time starts the count again, and a fault of any other kind holds the
item at once. The server counts the timeouts in memory, so a restart starts the count again.

Refresh stores the faults of the evaluation it writes. A timeout fault holds the limit and the name
of the request that passed it. [`boxxy why`](./scheduling.md#claim-order) shows each stored fault.

Bind a filing intent to the item that holds its key, even if that item has ended or the new filing
fields would fail routing. Refuse the binding if the holder is outside the parent's try or if a live
parent finds a try item. Route only a new child, using the parent's version. Keep filing bindings
through later replays that omit the filing or fault, so the store can deliver the child's end reason
and value to an open parent when the child ends. If the child has already ended when the binding
commits, refresh writes the result into the parent in that commit. See
[how tries scope child filing keys](./tries.md#drafts-and-pinned-items).

## The refresh commit

The store tracks the item's change count and the count its stored evaluation covers. In one
transaction, read the inputs and the triggering fact's sequence. Call deployment code outside that
transaction. Before writing, refresh checks in a later transaction that the item is still open, the
change count still matches the snapshot, and no other evaluation has covered that count. Refresh
also checks that each child key found vacant during routing is still vacant. If another caller has
filed an item under one of those keys, refresh discards the result.

Store the verdict, read set and replacement wanted runs in the same transaction as the intent writes
and any item end. Write the read set first so a report or cancel recorded by this evaluation can
make the item stale for another evaluation. For a fresh item, count a cancel, retry or report entry
only if the stored evaluation read that key. For an already stale item, count those entries even
under unread keys, because the evaluation in flight might read them. On replay, skip sending a
report again if one is recorded under the same key. See
[Facts and delivery](../records/facts-and-delivery.md) for how the report reaches its reporter.

Refresh reads the item again after a commit attempt. Keep stale wanted runs out of claims so a
worker cannot claim from an evaluation an edit or attempt change has invalidated. Refresh stops if a
draft-expiry hold is on record, even if a later message makes the item stale.
