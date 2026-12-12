# Evaluator isolation

The server runs deployment code in an evaluator process so the server can recover when a flow stalls or the child exits. The evaluator runs the bundle in a fresh JavaScript context and returns data for the server to act on. A caller can submit a draft only when the server is configured to rely on the host for filesystem and network isolation.

```mermaid
flowchart LR
    server["Server"]
    subgraph evaluator["Evaluator process"]
        context["Fresh JavaScript context"]
    end
    server -->|"Bundle and request data"| evaluator
    evaluator -->|"Reply data"| server
```

An evaluator runs a deployment bundle, the packaged JavaScript for one version. The owner can use a draft to run a try on a version built from submitted files. A try runs an item against that version without making the version live.

See [deployment versions](./versions.md) for what the server checks before keeping a version, [flow replay](../work/flow-replay.md) for how the server applies evaluation results, and [tries](../work/tries.md) for what a draft can run.

## Deployment code

When you bundle deployment code with Bun, you can import the deployment's own source, plug-in declarations selected in the bundler, and the evaluator's copies of `@boxxy/kit` and `zod`. At build time, the bundler rejects imports from deployment source that point outside the deployment's source tree or name unapproved packages. The bundler rejects dynamic imports that name either shared library directly because the evaluator loads both through `require`. Keep plug-in declarations separate from their server implementations so deployment authors can name the work a worker does without including the implementation.

The server sends the bundle and the names of installed plug-in capabilities, then sends the data needed for each request. The evaluator runs deployment flow code, deployment schema callbacks, routing and pool ordering for the server. The evaluator replays the flow from a snapshot of work item state. The server handles writes and dispatch. Keep deployment callbacks in the evaluator, including validation of values from callers and workers.

Even when the evaluator reuses the child process, it loads the bundle into a fresh context and checks the bundle again. Keep replay inputs explicit. The context starts without timers, `fetch` or `performance`, and the loader removes `Date` and `Math.random` from that context.

## Evaluator failures

The server runs one request at a time per version's evaluator. The server keeps the timer outside the child so it can kill the child on timeout even during a synchronous loop. The server gives startup and version checks more time than ordinary requests. After a timeout or exit, the evaluator host can start a replacement with the same bundle for the next request. The caller receives the failure. The evaluator host never retries the failed request.

Keep the failure in the operation that requested the evaluation. If a version check encounters a load failure or times out, the server refuses the submission. If replay fails to load or times out during item refresh, the server holds the item with a flow fault and produces no intents. The server stops filing if routing fails and holds the item during refresh if pool ordering fails. If parsing fails, the server rejects the value, including a reported outcome that would otherwise settle an attempt as successful.

When a request throws or the child cannot send its reply as data, the child reports the failure if it can still reply. The child keeps serving requests after logging an unhandled rejection that escapes a flow. The server stops evaluators it discards after a refused or duplicate version submission, and stops the evaluators it still tracks at shutdown. A stopped evaluator cannot start a replacement.

## Draft admission

Leave `drafts` unset or set it to `refused` until the host denies evaluators network access and limits file access to what they need to evaluate the bundle. The server checks for `drafts: accepted` before building a draft and reports `draft_refused` when configuration disallows the submission. Commit submissions use the same evaluator host without requiring the draft setting.

The server spawns the child without passing its environment variables. The JavaScript context and import rules restrict the interfaces that deployment code normally sees. Shared library functions come from the child process's own context. In the subprocess tests, deployment code reaches that process. The server starts the child the same way with drafts accepted and relies on the host to enforce the network and filesystem restrictions.
