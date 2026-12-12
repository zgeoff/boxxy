# Facts and delivery

Boxxy commits facts with the changes they describe. A flow replays its item's history, and sinks and reporters read committed facts from the outbox. The store records how far each reader got, so delivery can resume after a failure. A destination can see a repeat if boxxy loses the reader's progress after delivery.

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

A fact is a record of what boxxy observed or decided. The outbox holds those records in one sequence across items. A sink takes batches from that stream. A reporter takes deliveries selected by a flow's bindings, which say what to send and with which settings. A cursor is the last fact sequence a reader has passed.

See [flow replay](../work/flow-replay.md) for how boxxy evaluates item history and [deployment versions](../deployment/versions.md) for which versions the server keeps available for binding lookups.

## Facts and item history

Order facts by the sequence the outbox assigns. Use their timestamps for display or elapsed time. The store allocates the sequence inside the write transaction, so a rolled-back write leaves neither a fact nor a gap. History has a separate sequence per item for replay.

Use one write path per fact type so all callers record the event when they observe it. The store matches new entries that require a fact to distinct facts from the same transaction by type, item and any relevant key, name or attempt ID. A missing required match rolls back the transaction. A fact can stand on its own, as when the server records `call.refused` in a separate transaction.

The store exempts copied history from matching because the original event already has its record. Copying leaves the change count alone. The store checks the child's ended state for uncopied `filed-item-ended` entries. A parent can therefore record the result of a child that ended in an earlier transaction.

## Causes of changes

An open item becomes stale when its change count differs from the count used for its stored evaluation. A cancel, retry or report entry leaves a fresh evaluation fresh if the evaluation did not read that key. The entry still needs its fact. Save the evaluation's read keys before applying its intents so the store can tell whether those writes make another replay necessary.

Before commit, the store sets the cause for items whose change count moved. It uses the sequence of the transaction's first fact about the item, so siblings filed together get their own causes. With no fact about the item, the store uses the transaction's first fact. A transaction that writes zero facts leaves the previous cause in place, as when refresh counts a change for a different live version. During refresh, boxxy saves the cause it read as the evaluation's trigger, which still explains that evaluation after the item's cause moves again.

## Cursors and refusals

Keep reader names stable. The store keys cursors by kind and name, and a reader without a cursor starts at the beginning. The server refuses duplicate sink names and duplicate reporter declarations at startup.

The sender calls destinations outside store transactions and saves progress separately. If a write succeeds and progress is lost, the sender can repeat the write. Make destinations safe to call again with the same fact sequence. For a reporter, account for the binding as well, since one fact can have several intended deliveries.

An explicit refusal stops that reader in memory. When the owner restarts the server, the reader can resume from its stored cursor. A refusal or error leaves other readers free to advance.

## Sink batches

Sinks read the full stream, including facts marked as tries. A `stored` answer advances the cursor through the batch and clears the saved batch end. On `retry`, the store leaves the cursor in place and saves the batch's last sequence, so the next pass sends the same range even if more facts arrive or the batch size changes. After a thrown error, the sender retries and honors any saved batch end. A refusal leaves the cursor as it was.

## Reporter deliveries

A reporter passes facts that have no delivery for it, including facts marked as tries. The sender offers non-try `report.sent` facts through the named reporter's matching bindings. The sender can also offer `item.held` and `item.ended` as whole facts. It looks up bindings for the item's flow in the version named by the fact, so a change to the live deployment cannot redirect a pending delivery. A missing item or version stalls the reporter's pass. Invalid binding settings can stall it too, because the reporter host parses them before calling the reporter.

The sender passes a fact after all its bindings answer `delivered`. On `retry` or `refused`, the sender saves progress through the preceding facts. It retries on the next pass after `retry`, starting again at the first binding. A thrown error also leaves the reporter eligible for the next pass, but aborts before the sender saves progress, so earlier deliveries from that pass can repeat too.
