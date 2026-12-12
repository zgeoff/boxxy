# Attempts

Dispatch claims a run before asking a worker to start it, so the store can account for the attempt while the worker call is in flight. The store owns the claim and records how it ends. The worker owns the execution and answers for it by attempt ID, even when dispatch has yet to learn the session ID. A settlement gives replay an entry in the item's history, while a return lets replay consider requesting the run again.

```mermaid
flowchart LR
    W[Wanted run] -->|Claim| S[Starting]
    S -->|Start acknowledged| R[Running]
    S -->|Start answer unknown| U[Reconciling]
    U -->|Same attempt, start acknowledged| R
    R -->|Accept done reading| C[Closing]
    U -->|Accept done reading at or past the deadline| C
    C -->|Parse outcome| E[Settled]
```

A run is work a flow requests under a key on one item. A wanted run is a request ready for dispatch to consider. An attempt is one claim of that run. A session ID is the worker's name for the execution context, which an agent worker can reuse across attempts.

[Flow replay](./flow-replay.md) explains why a flow wants a run, and [scheduling](./scheduling.md) explains which wanted run receives seats. [Deployment versions](../deployment/versions.md) explains which versions the server keeps. [Tries](./tries.md) explains how a copy reuses recorded inputs, and [attempt usage](../records/attempt-usage.md) explains how the worker accounts for the work done in a resumed session.

## Claims and worker calls

Dispatch commits the new `starting` attempt, its seats, removal of the wanted run, and `attempt.claimed` in one transaction. After claim, an interruption before or during start leaves the attempt for a later tick. Keep worker calls outside that transaction and keep one dispatch pass in flight so two passes in the same loop cannot drive the same attempt concurrently.

Use the claimed version for the recipe, worker settings, files, timeout, and outcome schemas throughout the attempt. Dispatch rebuilds the start request with the stored run input and the item's current context. If the server lacks the claimed version, dispatch leaves the attempt open with its seats held. If a tick throws, dispatch logs the error and moves on to the other attempts.

## Uncertain starts

Use the attempt ID as the start's idempotency key. While a worker still knows that ID, a repeated start must recover its original answer without launching the work again. Dispatch saves the session and the worker's start record with `attempt.started` when it accepts that answer. The built-in workers keep their live attempt state in memory. After a host restart, a read can report `gone` even if the agent's session record and worktree still exist.

When the worker reports an unknown start, dispatch keeps the seats and reads that same attempt. Before the timeout, dispatch repeats an uncancelled attempt's start during reconciliation, even after a result, to recover the session and start record. If the worker has no trace of the attempt, repeating the start can launch it under the same ID. The timeout runs from the tick that records the start, or from the claim until a start is recorded. At or past the deadline, a tick asks the worker to stop an attempt reported as going or a reconciling attempt reported as gone. A terminal reading can still decide the end after that deadline, even when dispatch never recovered the start record.

## Settlements and returns

Before parsing an accepted `done` reading under the claimed step's outcome schema, dispatch writes `closing`. Parsing runs outside the store transaction because it runs deployment code. Without a committed cancel, dispatch settles with the parsed value or settles as failed if it refuses the outcome or value. If parsing is interrupted, a later tick reads the attempt from the worker again. The attempt can return as lost if the worker no longer has it.

Dispatch commits the end, the release of the seats, and the corresponding fact together. A settlement appends an `attempt` entry to the item's history. A return records the reason on the attempt and marks the item stale, so replay sees the return count without an attempt result. Without a committed cancel, capacity and host-unavailable refusals and worker usage limits return the attempt and trigger pool backoff. A return for a lost attempt adds no backoff. An uncancelled attempt fails on other start refusals, such as a missing process or failed worktree setup.

## Cancellation and retry

`run.cancel` and `run.retry` address an item and a run key. Both need a live version and refuse a missing or ended item. Cancel requires a wanted run or an open attempt under that key. With the item open and no wanted run under the key, a repeat cancel of a marked open attempt succeeds without writing history. Once the key has neither a wanted run nor an open attempt, cancel returns `run_not_found`.

The owner, the flow, or the end of an item can cause dispatch to record a cancel. The transaction removes the wanted run and appends the cancel to history with `run.cancelled`. For an open attempt, a cancel counts when it follows the claim's history position. A tick that begins with a marked cancel asks the worker to stop even without a start answer. The end transaction reads the attempt again, so a cancel that commits first wins over a concurrent result or return. A settlement that commits first stands. Keep the seats until dispatch commits the attempt's end.

Replay counts settlements without a kept result toward `attempts` and counts returns against a configured `returnedMax`. A retry needs a stored hold on the used-up key. A known run key without an eligible hold yields `key_not_used_up`, and an unknown run key yields `run_not_found`. The retry resets both budgets while preserving earlier attempts. If replay wants the run again, it enters the queue with a new wanted time. Dispatch checks history and return counts as well as the verdict, because an old hold can remain visible after the owner has already reopened the key.

## Agent sessions

An agent run normally starts a fresh session. When replay validates a start, `continues` requires a worker that supports resuming and a key already bound to the same step. That check permits a predecessor that is still going. When dispatch reads the attempt, the store looks up the newest attempt under the named key on the same item. An older attempt's session cannot stand in for a newer attempt that has none.

The agent host resumes only when it has the prior session ID and can find its record and original worktree for the same repo. A chain of continuations can therefore use the first worktree while each claim keeps its own attempt ID. If dispatch supplies a predecessor but the host cannot reuse its session, a successful fresh start records `fresh: 'true'`. Dispatch holds a copy that wants to continue a run whose latest settlement is copied and which has no open attempt on the copy.

The host rechecks the installed agent's permissions for the step, tools, and repo before starting or resuming. Deployment acceptance cannot check the repo of a future run or guarantee that the host's settings still match. Keep the start checks on the resume path too, because a session on disk does not carry permission to run again.
