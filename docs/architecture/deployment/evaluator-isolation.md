# Evaluator isolation

The server runs deployment code in an evaluator process so the server can recover when a flow stalls
or the child exits. The evaluator runs the bundle in a fresh JavaScript context and returns data for
the server to act on. A caller can submit a draft only when the server install's configuration
accepts drafts. Accept them only once the install runs each evaluator in a sandbox command.

```mermaid
flowchart LR
    server["Server"]
    subgraph evaluator["Evaluator process"]
        context["Fresh JavaScript context"]
    end
    server -->|"Bundle and request data"| evaluator
    evaluator -->|"Reply data"| server
```

An evaluator runs a deployment bundle, the packaged JavaScript for one version. The owner can use a
draft to run a try on a version built from submitted files. A try runs an item against that version
without making the version live.

See [deployment versions](./versions.md) for what the server checks before keeping a version,
[flow replay](../work/flow-replay.md) for how the server applies evaluation results, and
[tries](../work/tries.md) for what a draft can run.

## Deployment code

When you bundle deployment code with Bun, you can import the deployment's own source, plug-in
declarations selected in the bundler, and the evaluator's copies of `@boxxy/kit` and `zod`. At build
time, the bundler rejects imports from deployment source that point outside the deployment's source
tree or name unapproved packages. The bundler rejects dynamic imports that name either shared
library directly because the evaluator loads both through `require`. It also refuses build-time
macros, because only the evaluator may run submitted code. Keep plug-in declarations separate from
their server implementations so deployment authors can name the work a worker does without including
the implementation.

The server sends the bundle and the names of installed plug-in capabilities, then sends the data
needed for each request. The evaluator runs deployment flow code, deployment schema callbacks,
routing, pool ordering and the sources that turn a feed's payload into filings for the server. The
evaluator replays the flow from a snapshot of work item state. The server handles writes and
dispatch. Keep deployment callbacks in the evaluator, including validation of values from callers
and workers.

Even when the evaluator reuses the child process, it loads the bundle into a fresh context and
checks the bundle again. Keep replay inputs explicit. The context starts without timers, `fetch` or
`performance`, and the loader removes `Date` and `Math.random` from that context.

## Evaluator failures

The server runs one request at a time per version's evaluator. The server keeps the timer outside
the child so it can kill the child on timeout even during a synchronous loop. The server gives
startup and version checks more time than ordinary requests. After a timeout or exit, the evaluator
host can start a replacement with the same bundle for the next request. The caller receives the
failure. The evaluator host never retries the failed request: the operation that sent it decides
whether to send it again. A command that fails to start, exits before the evaluator is ready, or
ends by a signal fails the request with a message that says so.

The two limits are in the subprocess host's
[constants](../../../adapters/evaluator-subprocess/src/constants.ts). `startServer` takes
`evaluatorLimits` to replace both, for a local install whose tests run on a loaded host, where a
cold evaluator can pass the usual limits. The `bun verify` harness's example server raises them. A
server install leaves them out, so it keeps the usual limits.

Keep the failure in the operation that requested the evaluation. When the child exits or cannot load
the bundle during a route, an order, a replay or a source, the server records an `evaluator-lost`
fault, which a flow that threw never produces. A source fired for a delivery that times out goes
through the route's retry, and a delivery whose evaluator was lost answers `retry` to the feed, as
[item sources](../work/item-sources.md#failures-and-answers) says. If a version check encounters a
load failure or times out, the server refuses the submission. If replay fails to load during item
refresh, the server holds the item with a flow fault and produces no intents. Item refresh handles a
timeout of its own requests as [Flow replay](../work/flow-replay.md#verdicts-and-intents) says. If a
filing route or pool ordering fails in another way during refresh, the server holds the item with a
flow fault. A person's filing handles a timeout of its route as
[Flow replay](../work/flow-replay.md#the-filed-flow) says, and a copy filing handles a timeout of
its replays as [Tries](../work/tries.md#reruns) says. If parsing fails, the server rejects the
value, including a reported outcome that would otherwise settle an attempt as successful.

When a request throws or the child cannot send its reply as data, the child reports the failure if
it can still reply. The child keeps serving requests after logging an unhandled rejection that
escapes a flow. The server stops evaluators it discards after a refused or duplicate version
submission, and stops the evaluators it still tracks at shutdown. A stopped evaluator cannot start a
replacement.

## Draft admission

A draft's flow gets an item and its history. With the network it could send that data out unseen,
and it could copy any host file it can read into a report. Leave `drafts` unset or set it to
`refused` until the install's `evaluatorCommandPrefix` runs each evaluator in a
[sandbox command](#the-sandbox-command) that denies it the network and the host's files. If a draft
reaches version admission without `drafts: accepted`, the server returns `draft_refused` before
building it. Commit submissions use the same evaluator host without requiring the draft setting.

The server adds no sandbox itself, and never checks what a prefix denies. The two settings are
independent. Setting a prefix accepts no drafts, and the server accepts drafts with no prefix set.

The server spawns the child with an empty environment and passes none of its own variables. The
JavaScript context and import rules restrict the interfaces that deployment code normally sees.
Shared library functions come from the child process's own context. In the subprocess tests,
deployment code reaches that process. The context keeps a flow deterministic and stops no hostile
flow, so only the sandbox command denies a draft the network and the host's files.

## The sandbox command

The host starts each evaluator from two paths: the Bun runtime, and the evaluator's entry file,
`run-evaluator.ts`. To sandbox it, set `evaluatorCommandPrefix` in the server install's
configuration to a function that takes both paths and returns the argv to put before them, such as a
`bwrap` call. The host calls the function once for each evaluator it spawns. The bundle comes over
the IPC channel and never lands on disk, so the function gets no bundle path.

Make the prefix command do each of these:

- keep the IPC file descriptor and the empty environment the host gives it, because the evaluator
  gets its bundle and each request over that channel;
- end its child when the host kills it, because the host kills the command, not the evaluator, when
  the evaluator passes a [time limit](#evaluator-failures) or stops;
- bind read-only the runtime, the system libraries the runtime loads, and the folders that hold the
  entry and its imports. The entry imports the versions module, zod and `@zgeoff/std` through the
  workspace's `node_modules`, so bind the install's root.

A draft can read every file that the sandbox binds, so keep secrets outside the bound folders. The
server never checks what a prefix denies, so test your prefix before you accept drafts:

1. Run the prefix's argv, then the runtime, then this script:

   ```bash
   -e 'console.log("started"); try { require("fs").readFileSync("/etc/hostname"); console.log("file read"); } catch { console.log("file denied"); } try { await fetch("https://example.com"); console.log("network reached"); } catch { console.log("network denied"); }'
   ```

   Expect the lines `started`, `file denied` and `network denied`. When `started` is missing, the
   prefix failed before Bun ran, and the run proves nothing: fix the prefix and run it again.

2. Run the runtime and the same script without the prefix. Expect `started`, `file read` and
   `network reached`.

On Linux, `bwrap` alone denies both the network and the host's files. In the flow evaluation spike,
`unshare -rn` denied the network only, and Node's `--permission` has no network control. This prefix
binds the system libraries, the runtime and the install's root, where `installRoot` holds the
install's root folder:

```ts
const evaluatorCommandPrefix: ServerConfig['evaluatorCommandPrefix'] = ({ runtime }) => [
  ...['bwrap', '--unshare-all', '--die-with-parent', '--new-session'],
  ...['--ro-bind', '/usr', '/usr'],
  ...['--symlink', 'usr/lib', '/lib'],
  ...['--symlink', 'usr/lib64', '/lib64'],
  ...['--dev', '/dev', '--tmpfs', '/tmp'],
  ...['--ro-bind', runtime, runtime],
  ...['--ro-bind', installRoot, installRoot],
];
```

`--die-with-parent` ends the evaluator when the host kills `bwrap`. The evaluator writes to the
server's stderr, which can be a terminal. `--new-session` stops a draft from pushing keystrokes into
that terminal, where they would run outside the sandbox.

The prefix mounts no `/proc`, because `bwrap` can't mount one inside an unprivileged container. On
some hosts, Bun 1.4.3 aborts at start without `/proc`, so the smoke test prints no `started`. On
such a host, add `--proc /proc` to the prefix.
