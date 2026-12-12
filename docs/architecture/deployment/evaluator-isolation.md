# Evaluator isolation

The server runs deployment code in an evaluator process so it can recover when a flow stalls or the child exits. The evaluator runs the bundle in a fresh JavaScript context and returns data for the server to act on. A caller can submit a draft only when the server is configured to rely on the host for filesystem and network isolation.

```mermaid
flowchart LR
    server["Server"]
    subgraph evaluator["Evaluator process"]
        context["Fresh JavaScript context"]
    end
    server -->|"Bundle and request data"| evaluator
    evaluator -->|"Reply data"| server
```

An evaluator runs a deployment bundle, the packaged JavaScript for one version. A draft lets the owner use a version built from submitted files for a try, which runs an item against that version without making it live.

See [deployment versions](./versions.md) for what the server checks before keeping a version, [flow replay](../work/flow-replay.md) for how the server applies evaluation results, and [tries](../work/tries.md) for what a draft can run.

## Deployment code

With the Bun bundler, deployment code can import its own source, plug-in declarations selected in the bundler, and the evaluator's copies of `@boxxy/kit` and `zod`. When resolving imports at build time, the bundler refuses paths from deployment source that point outside its source tree and unapproved package names. It refuses dynamic imports that name either shared library directly because the evaluator's loader handles those libraries through `require`. Keep plug-in declarations separate from their server implementations so a deployment can name the work a worker does without receiving the implementation.

The server sends the bundle and the names of installed plug-in capabilities, then sends the data needed for each request. The evaluator runs deployment flow code, deployment schema callbacks, routing and pool ordering for the server. The evaluator receives a snapshot of work item state for replay, so the server keeps control of writes and dispatch. Keep deployment callbacks on that side of the process boundary, including validation of values from callers and workers.

The evaluator loads the bundle into a fresh context and checks it again even when it reuses the child process. Keep replay inputs explicit. The context starts without timers, `fetch` or `performance`, and the loader removes `Date` and `Math.random` from that context.

## Evaluator failures

The server runs one request at a time per version's evaluator. It times the child from outside the child, with a longer allowance for startup and version checks than for ordinary requests, so even a synchronous loop can be cut off. On timeout the server kills the child. After a timeout or exit, the evaluator host can start a replacement with the same bundle for the next request. The failed request returns a failure to its caller and is not retried by the evaluator host.

Keep the failure in the operation that requested the evaluation. A failed load or timeout during a version check refuses the submission. During item refresh, a failed replay load or timeout produces a hold with a flow fault and yields no intents. A failed route prevents filing, and a failed pool order holds the item during refresh. A parse failure rejects the value, including a reported outcome that would otherwise settle an attempt as successful.

If a request throws or its reply cannot be sent as data, the child reports the failure while it can still reply. The child keeps serving requests after logging an unhandled rejection that escapes a flow. The server stops evaluators it discards after a refused or duplicate version submission, and stops the evaluators it still tracks at shutdown. A stopped evaluator cannot start a replacement.

## Draft admission

Leave `drafts` unset or set it to `refused` until the host denies evaluators network access and limits file access to what they need to evaluate the bundle. The server checks for `drafts: accepted` before building a draft and reports `draft_refused` when configuration disallows the submission. Commit submissions use the same evaluator host without requiring the draft setting.

The server spawns the child without passing its environment variables. The JavaScript context and import rules restrict the interfaces that deployment code normally sees. Shared library functions come from the child process's own context, and the subprocess tests demonstrate that deployment code can reach that process. The server starts the child the same way with drafts accepted and relies on the host to enforce the network and filesystem restrictions.
