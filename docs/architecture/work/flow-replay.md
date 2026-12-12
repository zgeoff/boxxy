# Flow replay

Boxxy chooses a flow when it files a work item and stores that choice on the item. It runs the flow
from the beginning against the current item and its recorded history, so a result from an earlier
attempt can answer the same request on the next replay. Replay returns a verdict and intents for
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

A verdict says whether the item waits, holds or ends. An intent asks refresh to queue or cancel a
run, file an item or record a report. A run is a keyed request for a step. An attempt is one claim
of that request, which dispatch can settle or return.

[Deployment versions](../deployment/versions.md) covers which versions the server can evaluate.
[Scheduling](./scheduling.md) covers how live policy places and orders wanted runs.
[Attempts](./attempts.md) covers what happens after a claim.
[Tries](./tries.md) covers copies of history and runs pinned to drafts.

## The filed flow

The item type either names a flow or picks one from the item's key, title and parsed fields.
Routing checks the fields against the item type and then the chosen flow's input. Both checks run
synchronously during filing. Keep the submitted fields in storage so replay can parse them under
the version it runs, where these checks can await refinements. For `item.file`, a failed schema
check returns `fields_refused`. A missing item type, route result with the wrong shape or failed
evaluator also stops filing before the item and its `item.filed` fact can commit.

For `item.file`, a key already in use returns `filed: false` before routing, even if the server
has no live version. A new key requires a live version. Check the key again in the filing
transaction so two callers cannot create separate items under it while routing runs outside the
transaction.

An edit can change the inputs to the stored flow. A new live version can change the code that
replays that name for items on live. Preserve the stored choice across both changes. If the version
lacks the flow or item type, or its schemas refuse the stored fields, replay holds with a fault.
Refresh skips a pinned item whose version is unavailable.

## Keys and recorded results

Replay starts with the current item, ordered history, open attempts and filings, and counts of
returned attempts. Keep a key tied to the same step name, filing or named report across history,
open attempts and filings, and calls in the same evaluation. Reusing it for a different effect
faults with `key-reused`. Repeating a start for the same step and key within one evaluation returns
the first handle, the promise through which the flow reads the result.

The latest retry clears the earlier attempts and cancellation from the run's replay state and resets
which returns count toward its budget. The key keeps its recorded effect. Replay returns the newest
completed result since that retry whose outcome the recipe keeps. That result stands even if the
flow computes different input now. For a run that still needs a result and has not been cancelled,
replay checks the step input and refuses a continuation unless the worker supports it and the
target key already names another run of the same step. The kit's race helper picks the available
result that landed first in history, so promise scheduling cannot change the winner on replay.

The owner can send a message through `item.send` to an open item. The server checks the stored
flow's message contract and rejects an unknown name or a value that fails parsing or cannot be
stored as JSON after parsing. It checks that the item is still open when it records the message,
so a close during validation can still refuse the send. Replay reads messages of a given name in
history order, with the sender and parsed value. The next read waits if that name has no further
entry. Keep the reads local to the evaluation so replay reads the same stream from the beginning.

## Verdicts and intents

`item.close` ends the item in the same transaction that records the close. If replay sees a close
entry in its history, it returns that end before running the flow. An explicit hold can still
leave wanted runs. If filing checks pass, refresh applies an explicit end with its other valid
intents and no wanted runs. Cancel intents keep their starts out of the wanted set. Without an
explicit verdict, replay waits if it sees a wanted or going start, an open filing request or a
pending message read. When those waits run out, replay holds, naming the first exhausted run key
if there is one.

A refused input, conflicting key or other replay fault discards the whole set of intents and holds
the item. The engine also faults a flow that stays pending after its promises have had a chance to
settle if it has no pending handle or message read. Keep the keys it read and the names it waited
on even when it faults. Refresh can also hold without applying intents when child filing or live
placement fails, or when a copied item would need a session that belongs to the original.

A filing intent binds to the item that holds its key, even if that item has ended or the new
filing fields would fail routing. Refuse the binding if the holder is outside the parent's try or
if a live parent finds a try item. Route only a new child, using the parent's version. Keep
filing bindings through later replays that omit the filing or fault, so the store can deliver the
child's end reason and value to an open parent when the child ends. If the child has already ended
when the binding commits, refresh writes the result into the parent then. When a try files a child,
scope its key in storage and strip that scope on replay. Leave step keys as written, even when
they start with the try's prefix.

## The refresh commit

The store tracks the item's change count and the count its stored evaluation covers. Refresh reads
the inputs and the triggering fact's sequence in one transaction, then calls deployment code
outside it. Before writing, refresh checks in a later transaction that the item is still open,
the change count still matches the snapshot, and no other evaluation has covered that count. It
also checks that child keys found vacant during routing are still vacant. If another caller has
filed one, refresh discards the result.

Store the verdict, read set and replacement wanted runs in the same transaction as the intent
writes and any item end. Write the read set first so a report or cancel recorded by this evaluation
can make the item stale for another evaluation. For a fresh item, count a cancel, retry or report
entry only if the stored evaluation read that key. For an already stale item, count those entries
even under unread keys, because the evaluation in flight might read them. A recorded report
prevents another send under the same key on replay. [Facts and
delivery](../records/facts-and-delivery.md) covers how the report reaches its reporter.

Refresh reads the item again after a commit attempt. Keep stale wanted runs out of claims so a
worker cannot claim from an evaluation an edit or attempt change has invalidated. A recorded
draft-expiry hold stops refresh even if a later message makes the item stale.
