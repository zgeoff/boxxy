# How boxxy runs work

A caller files a work item under a stable key. An evaluator replays the item's flow from stored
history to find the runs the flow requests. The server records a claim before it asks a worker to
execute an attempt. The server adds the settled outcome to the item's history so the evaluator can
use it on a later replay.

```mermaid
flowchart LR
    Caller[Caller] --> API[Server API]
    API -->|Commit filing| Work[(Work store)]
    API -->|Return filing result| Caller
    Work -->|Item and history| Refresh[Refresh]
    Refresh -->|Wanted runs| Work
    Work -->|Read wanted runs| Dispatch[Dispatch]
    Dispatch -->|Commit claim and seats| Work
    Dispatch -->|Drive attempt| Worker[Worker]
    Worker -->|Report result| Dispatch
    Dispatch -->|Record settlement| Work
```

A flow describes how an item moves forward. A wanted run is work the flow has asked for under a key.
A claim creates an attempt for that run. The flows, recipes and scheduling policy come from the
deployment. A version is a checked build of that deployment. A fact records what happened for
delivery outside the store.

## From a request to a claim

The CLI and MCP tools share the served API, except that `item.watch`, `deployment.plan` and the
`auth.*` procedures have no MCP tool. Before executing a procedure, the server validates its input
against the contract and runs middleware. A streamed procedure, such as `item.watch`, passes both
once, when the caller connects. When the middleware chain refuses a call, the server records
`call.refused` and skips the procedure. See
[access checks and delegated calls](system/access-control.md) before changing this boundary.

With `item.file`, the caller gets confirmation of a new filing once the server commits the item and
its filing fact. If middleware accepts the call, the fields hold no `body` key and the key exists,
the server returns `filed: false` even without a live version. To file a new key, the server needs a
live version and must route the item successfully. Evaluate outside the write transaction. Discard
results if the item's change count differs from what refresh read. See
[flow selection and replay](work/flow-replay.md).

Dispatch claims stored wanted runs. It reserves seats and records the attempt and its claim fact in
one transaction, so a worker starts from a committed claim. Dispatch uses the live version's
[scheduling policy](work/scheduling.md) and the recipe from the version that produced the run. See
how dispatch calls a worker and reconciles its reply in [attempts](work/attempts.md).

A plug-in can also start a feed, which hands outside events to the server. The server fires the live
deployment's sources on each event and files the items they return, with the same route and write as
a caller's filing and with no middleware. See [item sources](work/item-sources.md).

## Processes

```mermaid
flowchart LR
    CLI[CLI] -->|HTTP /rpc| Server[Server process]
    MCP[MCP client] -->|HTTP /mcp| OAuth[Optional OAuth handler]
    OAuth -->|Verified request| Server
    OAuth --> Auth[(OAuth store)]
    Server <-->|IPC| Eval[Evaluator child processes]
    Server --> Work[(Work store)]
    Server -->|Worker interface| Hosts[Plug-in worker hosts]
    Hosts -->|According to worker| External[Commands or agent sessions]
```

In the server install, wire the store, middleware, plug-in hosts and feeds into one server process.
Hosted functions run in that process. The evaluator child processes run deployment code and return
decisions over IPC. Keep attempt effects behind a worker host, and follow
[evaluator isolation](deployment/evaluator-isolation.md) before enabling drafts.

## Stores

The SQLite work store holds items and replay history, the latest evaluations and wanted runs,
attempts, seats and pool backoffs. It also holds the outbox and its delivery cursors. The store
rolls back a settlement history write without a matching fact. It also holds each deployment version
that is live, that an open attempt was claimed under, or that a hosted reporter has yet to be
offered a fact of. See [facts and delivery](records/facts-and-delivery.md).

The optional OAuth adapter stores credentials and grants in SQLite. The agent worker keeps session
records and worktrees on disk so it can resume with the same files on a later attempt and account
for that attempt's [usage](records/attempt-usage.md). It keeps them until dispatch
[forgets the item's attempts](work/attempts.md#forgetting-an-ended-items-attempts) after the item
ends.

The server keeps drafts and try cleanup tracking in memory. It stores each committed version while
the version is live, an open attempt was claimed under it, or a hosted reporter has yet to be
offered a fact decided under it, and loads those versions again at start, before it answers a call.
After a restart, refresh and claims resume on the saved live version with no put. Dispatch returns
an open attempt whose version failed to load. See [deployment versions](deployment/versions.md).

## Background passes

The server runs dispatch, delivery, draft expiry, try cleanup and the read for the
[`item.watch --ended`](work/flow-replay.md#watching-the-items-that-end) watchers on separate timers.
The ended-watch read runs at the dispatch interval. Each loop waits for its current pass to finish
before scheduling the next one, even after a pass throws. With a live version, dispatch runs refresh
and claim steps before moving open attempts forward. Then, with or without a live version, it
[forgets the attempts](work/attempts.md#forgetting-an-ended-items-attempts) of each ended item with
none open. Last, it reads the items that await a message, for
[`item.watch`](work/flow-replay.md#watching-the-items-that-await-a-message). Delivery reads
committed facts for sinks and sends selected facts to reporters on its own pass, so a sink or
reporter can get a fact some time after its write.

The owner tests a draft in a try. The server pins the try's work items to the draft version. When a
draft expires, the server puts open items from its tracked tries on hold. For a tracked try, the
server waits for the root item to end and its attempts to close before asking plug-ins to clean up
their work. See [tries](work/tries.md).

The optional OAuth adapter runs its own sweep for expired tokens and unfinished sign-ins. When the
adapter stops, it waits a limited time for a running sweep, because its database closes next, and
reports a sweep that is still running.
