# How boxxy runs work

A caller files a work item under a stable key. An evaluator replays the item's flow from stored history to find the runs it wants. The server records a claim before it asks a worker to execute an attempt. A settled outcome goes back into the item's history so the flow can use it on a later replay.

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

A flow describes how an item moves forward. A wanted run is work the flow has asked for under a key. A claim creates an attempt for that run. A deployment supplies the flows, recipes and scheduling policy. A version is a checked build of that deployment. A fact records what happened for delivery outside the store.

## From a request to a claim

The CLI and MCP tools share the served API. Before executing a procedure, the server validates its input against the contract and runs middleware. When the middleware chain refuses a call, the server records `call.refused` and skips the procedure. See [access checks and delegated calls](system/access-control.md) before changing this boundary.

With `item.file`, the caller gets confirmation of a new filing once the server commits the item and its filing fact. Once middleware accepts the call, a stored key returns `filed: false` without a live version. Filing a new key needs a live version and a successful route. Keep evaluation outside the write transaction and discard refresh results if the item's change count moved. See [flow selection and replay](work/flow-replay.md).

Dispatch claims stored wanted runs. It reserves seats and records the attempt and its claim fact in one transaction, so a worker starts from a committed claim. The live version supplies [scheduling policy](work/scheduling.md), while the attempt keeps the version of its recipe. Follow [attempts](work/attempts.md) for the boundary where dispatch calls a worker and reconciles its reply.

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

The server install wires the store, middleware and plug-in hosts into one server process. Hosted functions run in that process. The evaluator children run deployment code and return decisions over IPC. Keep attempt effects behind a worker host, and follow [evaluator isolation](deployment/evaluator-isolation.md) before enabling drafts.

## Stores

The SQLite work store holds items and replay history, the latest evaluations and wanted runs, attempts, seats and pool backoffs. It also holds the outbox and its delivery cursors. The store rolls back a settlement history write without a matching fact. See [facts and delivery](records/facts-and-delivery.md).

The optional OAuth adapter stores credentials and grants in SQLite. The agent worker keeps session records and worktrees on disk, so a later attempt can resume with the same files and account for its own [usage](records/attempt-usage.md).

The server keeps loaded versions, drafts and try cleanup tracking in memory. After a restart, use `versions.put` to load a live version and resume refresh and claims. An open attempt waits until the server has the version it was claimed on. See [deployment versions](deployment/versions.md).

## Background passes

The server runs dispatch, delivery, draft expiry and try cleanup on separate timers. Each loop waits for its current pass to finish before scheduling the next one, even after a pass throws. With a live version, dispatch runs refresh and claim steps before moving open attempts forward. Delivery reads committed facts for sinks and sends selected facts to reporters, so downstream receipt can lag behind a successful write.

The owner tests a draft in a try, which pins its work items to the draft version. Draft expiry puts open items of tracked tries on hold. For a tracked try, cleanup waits for the root item to end and its attempts to close before asking plug-ins to clean up their work. See [tries](work/tries.md).

The optional OAuth adapter runs its own sweep for expired tokens and unfinished sign-ins.
