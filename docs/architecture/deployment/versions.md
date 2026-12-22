# Deployment versions

boxxy identifies a deployment version by a hash of its executable bundle and the source text it
keeps for recipes. The server checks each version against its hosted plug-ins and any live contracts
before admitting it. When a commit submission passes, the server makes the version live. When a
draft submission passes, a try can pin the version. The server keeps admitted versions loaded so
work can still use the version by hash after the live version changes. It stores each committed
version while that version is live, an open attempt was claimed under it, or a hosted reporter has
yet to be offered a fact that was decided under it, and loads those versions again after a restart.

```mermaid
flowchart LR
    source["Submitted source"] --> bundle["Bundle"]
    bundle --> checks["Admission checks"]
    install["Installed plug-ins"] --> checks
    live["Live contracts"] --> checks
    checks --> retained["Version retained by hash"]
    retained -->|Commit submission| saved["Saved in the store"]
    saved --> current["Live version"]
    retained -->|If registration succeeds| draft["Draft registration"]
    current --> live
```

In a recipe, you define how boxxy runs a step on a worker. Live contracts include the schemas for
outcomes and messages that boxxy records in item history. A try is a test item that runs on a
draft's version.

Read about deployment code access and when the host can accept drafts in
[Evaluator isolation](./evaluator-isolation.md). Read about pinning, expiry and cleanup in
[Tries](../work/tries.md).

## Build and version hashes

When bundling succeeds, `boxxy build` and `boxxy check` report the hash of the bundle bytes. The
server shares that build code and uses its configured plug-in declaration entries with the Bun
bundler. The Bun bundler resolves imports from deployment source only to the supplied source,
allowed plug-in declarations and the evaluator's shared libraries. The same source can yield a
different bundle hash if the local and server builds resolve different plug-in declarations. The Bun
bundler replaces `process.env.NODE_ENV` in deployment source with `"production"`, whatever the
environment of the build.

The server hashes the bundle hash together with the sorted paths and decoded text of the files that
recipes declare through their worker settings schemas. If you name a directory in a recipe, the
server takes the files beneath it from the supplied source. The server refuses a missing path before
retaining the version. Build attempt requests from the version's retained text. Changing a
referenced file's decoded text in the submission changes the server's hash even when the bundle
bytes stay the same.

`versions.put` takes a commit label and source text. The server builds the submitted text without
looking up the label in Git. Both `versions.put` and `draft.put` derive the version hash from the
content alone.

## Admission and live contracts

`boxxy check` treats the deployment's declared plug-ins as installed and has no live contracts to
compare. For admission, the evaluator checks what the server hosts, by worker, function, process or
reporter name. A process counts as installed when the plug-in that supplies it also hosts the
process worker. After the evaluator accepts the declarations, the first server plug-in that declares
the recipe's worker, function or process can refuse the recipe.

When boxxy checks declarations, it catches duplicates, invalid plug-in settings and unbound reports.
A source on an event that no plug-in feeds, or on a schedule, fails with `source-never-fires`, for a
draft as for a commit. For admission, the evaluator reads the events the server's plug-ins feed from
the server install. See [item sources](../work/item-sources.md). To extend a plug-in step, declare a
step with the same name whose input and outcome JSON Schemas pass the base contract check. Recipes
and flows resolve to the extended step by name, including recipes and flows that came from the
plug-in. The check compares item fields with the input of a directly assigned flow and tests
potential pool matches for declared step and recipe pairs. After the check passes, boxxy decides
routes and ordering at runtime.

The server admits commit and draft submissions one at a time so it can check each submission against
the latest accepted commit, even when puts overlap. Until the server has a live version, it has no
live contracts to compare. A new install has none until its first commit, and a restart restores the
saved live version. For each step or flow you keep by name in the submission, the server compares
the output schemas of declared outcomes and incoming messages. Keep those schemas able to describe
values in item history. In those schemas, add optional fields without defaults because history can
lack those fields. The server refuses a removed outcome or message on a retained step or flow. A
message that is a union of objects compares as a union: adding a branch passes, a removed branch is
a narrowing because history can hold values only that branch took, a change inside a branch follows
the rules for an object, and an object message that becomes a union passes when a branch takes every
value the object took. If you drop the whole step or flow, the server skips that comparison. The
server compares the JSON Schema it can derive from the declarations, so a pass covers only what that
representation expresses.

## Versions in memory and in the store

The server keeps a manifest of checked declarations, including each source and its event, the recipe
files and an evaluator handle per admitted hash. After a submission passes admission, the server
reuses any entry it holds for the resulting hash. You can make a retained draft version live by
submitting it as a commit. The server keeps the old version in memory when it replaces the live
version. When a draft registration expires, the server keeps the draft version in memory. The server
counts unexpired registrations toward the draft limit. If the last slot fills while a draft is
building, registration can fail after the server has retained its version.

Ordinary items use the live version during evaluation. A try uses the version at its pinned hash
during evaluation, and an attempt uses its recorded version.

### What the store keeps

The store keeps a committed version while it is live, an open attempt was claimed under it, or a
hosted reporter has yet to be offered a fact decided under it. A row holds the hash, the built
bundle, the recipe files and whether the version is live. It holds the built bundle and never the
source, because a rebuild after a plug-in upgrade can resolve other plug-in declarations and give
another hash. The manifest and the deployment file references come from checking the bundle again,
and the store keeps no commit label.

When a commit submission passes admission, the server saves the version and marks it live in one
transaction, and only then makes it live in memory. If the save fails, the put fails and the
previous version stays live, in memory and in the store. The server saves no draft version. A draft
version that a commit later submits is saved then.

### Loading again after a restart

Before the server answers a call and before any background pass starts, it loads the saved live
version, each saved version that an open attempt was claimed under, and each saved version of a fact
that a hosted reporter's cursor has not passed. For each, the server starts an evaluator on the
saved bundle and runs the same check as a put against the installed plug-ins and recipe judges, with
no live contracts to compare, so an older version loads beside a newer one. The version keeps its
saved hash and recipe files, and the server never recomputes the hash from a rebuild. The saved live
version becomes the live version, and the next put compares its contracts against it.

A version that fails to load is logged on one line with its hash and the reason, and the server
still starts. When the saved live version fails to load, the server has no live version until the
next put, and calls that need one return `SERVICE_UNAVAILABLE`.

After the load, the server deletes each saved version that is not live, that no open attempt was
claimed under, and that no hosted reporter has yet to be offered a fact of. A reporter is offered
each `item.held` and `item.ended` fact and each report the flow sent to it, except a try's facts.
The server deletes only at start, never during a put or a dispatch pass, so nothing removes a
version that is about to be used. A version that failed to load keeps its row while it is live, an
open attempt uses it or such a fact needs it.

The server does not keep drafts across a restart, because draft expiry lives in memory too. A try on
a draft gets an error that the version is gone, and the owner can submit the draft again.

### An attempt whose version is not loaded

Dispatch waits for a live version before refreshing or claiming work. With a live version, it
returns an open attempt whose recorded version the server has not loaded, for example because a
server upgrade removed the plug-in that the version needs. The dispatch pass asks the attempt's
worker to stop the attempt, and returns it once the stop answers, or when no hosted worker can stop
it. The return then follows the usual path, as
[attempts](../work/attempts.md#returning-an-attempt-whose-version-the-server-lost) describes. The
work the attempt did may run again.

With no live version, dispatch leaves such an attempt alone, because the server may still be waiting
for its first put, and a return would throw away good work. An attempt that was open before the
store gained saved versions has none saved, so dispatch returns it once a live version exists.
