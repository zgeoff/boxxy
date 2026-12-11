# Versions and the evaluator

boxxy turns a deployment's source files into a version: one bundle of the deployment's code, checked
by the kit, with the files its recipes read. The code in a bundle never runs in the server's
process. Each version gets an evaluator, a child process that loads the bundle and answers the
server's requests to check the deployment, evaluate an item's flow, route an item, place runs in
pools, or parse a value with one of its schemas. Each request loads the bundle into a fresh context,
so the same request gets the same answer however many came before it.

```mermaid
flowchart LR
  files[source files] -->|"bundler"| build[buildVersion]
  build -->|"bundle, hash"| check[check in a new evaluator]
  check -->|"manifest, deployment files"| version[(version)]
  refresh[evaluate, route, order and parse requests] --> evaluator[the version's evaluator]
  version --- evaluator
```

A commit's version goes live when its put passes. When a put fails, the version before it stays
live, so the live version can lag the deployment repo's main branch. The next commit's check
compares against the live version's contracts.

Read [the kit](./kit.md#the-check) for the check and its faults, and [the engine](./engine.md) for
`evaluate` and `route`. Read [the versions design](../design/boxxy/versions.md) for keeping bundles
across a restart, which is not built yet.

## The bundle

The bundler on Bun builds the file `deployment.ts`, at the root of the source files, into one
CommonJS module, and the deployment is that file's default export. A deployment may import the kit,
zod, its own files and the declaration entry of each plug-in the server install names. The bundle
holds the plug-ins' code. The kit and zod stay imports, which the evaluator answers with its own
copies. The bundler refuses a dynamic import of either, because the evaluator's context can't load
one.

The bundler refuses every other import, with one message for each, so a deployment can't reach a
plug-in's `/server` entry, Node's modules, or a file outside its source. That refusal is a
`build-failed` fault, and the kit's `imports-server-package` fault never arises. A deployment's
tests import `@boxxy/testing`, and the bundler refuses it in `deployment.ts` and every file that
file imports. An import of a deployment's own file may leave out the file's extension, or name a
folder that holds an index file.

The same files give the same bundle bytes in any folder, because the bundler drops the path comments
that would hold the folder it built in. Keep it that way: the CLI, CI and the server each build the
files, and they agree on a hash only when the bytes agree.

## Hashes

`buildVersion` hashes the bundle, so the build's hash covers the plug-in code inside it. A version's
hash covers the build's hash and the text of the deployment files, so a changed prompt is a new
version even when the bundle is the same. A put of files that give a hash the server already keeps
returns that version, and stops the evaluator it started for the put.

## The put

Unless the server install's configuration accepts drafts, a put refuses every draft with
`drafts-unavailable` before it builds anything. A draft is code nobody reviewed, and the
child-process host gives its evaluator the network and the filesystem. Read
[the server](./server.md#drafts-and-tries) for the setting, and
[the versions design](../design/boxxy/versions.md#constraints) for why an evaluator gets neither. A
draft's put runs the same steps as a commit's, and keeps the draft's version beside the live one
without making it live.

The puts run one at a time, so each commit is checked against the version that the put before it
made live.

For a commit, the put builds the bundle, starts an evaluator on it, and asks for a check against the
live version's contracts. Once the check passes, the put asks the server install's plug-in that
hosts each recipe's worker, function or process to judge the recipe from the version's manifest, and
turns each reason the plug-in gives into a `recipe-refused` fault. A plug-in's code runs in the
server's process, never in the evaluator, so it judges the recipe's settings as the manifest holds
them.

The evaluator also names each path that a recipe's `deploymentFile()` settings hold, and the put
reads each one from the source files: a file as itself, a folder as each file under it. A path the
source lacks is a `missing-deployment-file` fault. The version keeps each path with the recipe that
names it, so an attempt's start gets its own recipe's files. A put with any fault stops its
evaluator and keeps nothing, so the live version stays.

The manifest keeps each plug-in's settings from the deployment, as the plug-in's settings schema
parsed them, by plug-in name. The start request's `pluginSettings` field holds the worker's own
plug-in's settings from the claimed version, so a change to them reaches new claims only. The
[attempt tick](./dispatch.md#attempts) fills that field. Read
[the SDK worker](./worker-agent-sdk.md#the-workspace) for the settings it reads. The manifest also
keeps each report and fact binding of each flow with its reporter and the binding's settings, which
a delivery to that reporter carries.

The manifest keeps each step's outcome schemas twice. The contracts hold them in zod's default JSON
Schema target, for the check against the live version. `startOutcomes` holds them in zod's draft-07
target, for a start's `outcomes`, because an agent host reads draft-07.

The versions live only in the server's memory, so a restart loses every version and its evaluator.

## The evaluator

The server starts each evaluator with an empty environment, and sends it the bundle and each request
over the IPC channel, with structured cloning. The evaluator answers one request at a time.

For each request, the evaluator runs the bundle in a new `node:vm` context and checks the deployment
again before it answers, so no module-level value carries from one request to the next. Both cost
less than a millisecond for a small deployment. The context has no timers, `fetch` or `performance`,
and the evaluator deletes `Date` and `Math.random` from it before the bundle runs. A flow that
reaches for one throws, and its evaluation faults as `threw` instead of taking a silent wrong
branch.

The removal holds only inside the context. The kit's objects come from the evaluator's own realm, so
code that climbs from a kit function to its constructor reaches the evaluator's globals, `process`
included. The context keeps a flow deterministic. It is no sandbox against a hostile flow, which is
why a draft waits for the host to deny the evaluator the network and the filesystem.

An error that bundle code throws comes from the context's own `Error`, so `instanceof Error` is
false for it. Test an error with `Error.isError`, as the engine and the kit's check do, or its
message reads as `Error: <message>`.

A `route` request runs the engine's `route` in the item's own version, and answers `threw` when the
version has no item type of that name. An `order` request goes to the live version, whose pools
place every run. It puts each run in the first pool whose `takes` matches the run's field bag, and
calls that pool's `order` with the run's item fields, step, recipe, wanted time and filing time. A
run that no pool takes gets no pool and no sort key. An `order` that throws or answers no sort key
fails the whole request as `threw`.

A callback that a flow chains on a handle without awaiting it can throw during the drain. The
evaluator logs that rejection to its stderr and keeps answering.

## Time limits

The server kills an evaluator that passes the load limit while it starts or answers a check, or the
shorter request limit while it answers an evaluation, a parse, a route or an order. Read
[the versions design](../design/boxxy/versions.md#constraints) for both limits. A killed evaluation
holds its item with the `timed-out` fault, a killed route or order answers `timed-out`, and a killed
parse fails with a message. The next request starts a new evaluator, so a flow that loops forever
costs its own item and no other. An evaluator that exits on its own fails the request it was
answering, and the next request starts a new one too.
