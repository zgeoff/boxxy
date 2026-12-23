# Facts and delivery

Boxxy commits facts with the changes they describe. A flow replays its item's history, and sinks and
reporters read committed facts from the outbox. The store records each reader's progress so readers
can resume after a failure. Boxxy can deliver the same fact again if it loses the reader's progress
after delivery.

```mermaid
flowchart LR
    subgraph commit[Store transaction]
        history[Item history]
        changes[Item state and change count]
        outbox[Outbox]
    end
    history --> replay[Flow replay]
    outbox --> sink[Sink]
    outbox --> reporter[Reporter]
    sink --> cursors[Stored cursors]
    reporter --> cursors
```

A fact is a record of what boxxy observed or decided. The outbox holds those records in one sequence
across items. A sink takes batches from that stream. Boxxy uses the flow's bindings to select what
to send to a reporter and which settings to use. A cursor is the last fact sequence a reader has
passed.

See [flow replay](../work/flow-replay.md) for how boxxy evaluates item history and
[deployment versions](../deployment/versions.md) for which versions the server keeps available for
binding lookups.

## Facts and item history

Order facts by the sequence the outbox assigns. Use their timestamps for display or elapsed time.
The store allocates the sequence inside the write transaction, so a rolled-back write leaves neither
a fact nor a gap. History has a separate sequence per item for replay.

Use one write path per fact type so all callers record the event when they observe it. The store
matches each new entry that requires a fact to a distinct fact from the same transaction. It matches
by type, item and any relevant key, name or attempt ID. If the store can't match a required entry,
it rolls back the transaction. The server can record a fact on its own, as it does with
`call.refused` in a separate transaction.

The store skips matching for copied history because boxxy recorded the original event. The change
count stays the same when boxxy copies history. For an uncopied `filed-item-ended` entry, the store
checks the child's ended state so the parent can record the result of a child that ended in an
earlier transaction.

## Causes of changes

An open item becomes stale when its change count differs from the count used for its stored
evaluation. An evaluation stays fresh after a cancel, retry or report entry if it was fresh before
and never read the entry's key. Record a fact for the entry even in that case. Save the evaluation's
read keys before applying its intents so the store can tell whether those writes require another
replay.

Before commit, the store sets the cause for each item whose change count changed. It uses the
sequence of the transaction's first fact about the item, so siblings filed together get their own
causes. If the transaction has no fact about the item, the store uses the transaction's first fact.
If the transaction writes no facts, the store keeps the previous cause, as when refresh counts a
change for a different live version. During refresh, boxxy saves the cause it read as the
evaluation's trigger. You can use the trigger to explain that evaluation after the item's cause
changes again.

## Cursors and refusals

Keep reader names stable. The store identifies each cursor by reader kind and name. A reader without
a cursor starts at the beginning. The server refuses duplicate sink names and duplicate reporter
declarations at startup.

The sender calls destinations outside store transactions and saves progress separately. If a write
succeeds and progress is lost, the sender can repeat the write. Make destinations safe to call again
with the same fact sequence. For a reporter, account for the binding as well, since one fact can
have several intended deliveries.

Boxxy stops a reader in memory when the destination explicitly refuses delivery. When the owner
restarts the server, the reader can resume from its stored cursor. Other readers can keep advancing
after a refusal or error.

## Sink batches

Sinks read the full stream, including facts marked as tries. When a sink answers `stored`, the store
advances the cursor through the batch and clears the saved batch end. On `retry`, the store keeps
the cursor at its current position and saves the batch's last sequence, so the sender retries the
same range even if more facts arrive or the batch size changes. After a thrown error, the sender
retries and uses any saved batch end. On refusal, the store keeps the cursor at its current
position.

## Reporter deliveries

A reporter passes facts that have no delivery for it, including facts marked as tries. The sender
offers non-try `report.sent` facts through the named reporter's matching bindings. The sender can
also offer `item.held` and `item.ended` as whole facts. The sender looks up bindings for the item's
flow in the version named by the fact, so a change to the live deployment cannot redirect a pending
delivery. The sender passes a fact whose version the server
[no longer keeps](../deployment/versions.md#loading-again-after-a-restart), so a missing version
holds up no later delivery to a reporter that joins a server already in use. Between restarts, the
sender logs each such version once for each reporter. The reporter's pass stalls if the item is
missing or a saved version failed to load. The pass can also stall if the binding settings are
invalid, because the reporter host parses them before calling the reporter.

The sender passes a fact once the reporter answers `delivered` for every binding. On `retry` or
`refused`, the sender saves progress through the preceding facts. After `retry`, the sender starts
again at the fact's first binding on the next pass. If an error is thrown, the sender aborts before
saving progress. The reporter is still eligible for the next pass, so the sender can repeat earlier
deliveries from the aborted pass.
