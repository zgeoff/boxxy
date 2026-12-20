# Deployment versions

boxxy identifies a deployment version by a hash of its executable bundle and the source text it
keeps for recipes. The server checks each version against its hosted plug-ins and any live contracts
before admitting it. When a commit submission passes, the server makes the version live. When a
draft submission passes, a try can pin the version. The server keeps admitted versions in memory so
work can still use the version by hash after the live version changes.

```mermaid
flowchart LR
    source["Submitted source"] --> bundle["Bundle"]
    bundle --> checks["Admission checks"]
    install["Installed plug-ins"] --> checks
    live["Live contracts"] --> checks
    checks --> retained["Version retained by hash"]
    retained -->|Commit submission| current["Live version"]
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
different bundle hash if the local and server builds resolve different plug-in declarations.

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
the latest accepted commit, even when puts overlap. Until the server accepts a commit after startup,
it has no live contracts to compare. For each step or flow you keep by name in the submission, the
server compares the output schemas of declared outcomes and incoming messages. Keep those schemas
able to describe values in item history. In those schemas, add optional fields without defaults
because history can lack those fields. The server refuses a removed outcome or message on a retained
step or flow. A message that is a union of objects compares as a union: adding a branch passes, a
removed branch is a narrowing because history can hold values only that branch took, a change inside
a branch follows the rules for an object, and an object message that becomes a union passes when a
branch takes every value the object took. If you drop the whole step or flow, the server skips that
comparison. The server compares the JSON Schema it can derive from the declarations, so a pass
covers only what that representation expresses.

## Versions in memory

The server keeps a manifest of checked declarations, including each source and its event, the recipe
files and an evaluator handle per admitted hash. After a submission passes admission, the server
reuses any entry it holds for the resulting hash. You can make a retained draft version live by
submitting it as a commit. The server keeps the old version in memory when it replaces the live
version. When a draft registration expires, the server keeps the draft version in memory. The server
counts unexpired registrations toward the draft limit. If the last slot fills while a draft is
building, registration can fail after the server has retained its version.

Ordinary items use the live version during evaluation. A try uses the version at its pinned hash
during evaluation, and an attempt uses its recorded version. When the server restarts, it clears the
version table and the live reference. Calls that need a missing version return
`SERVICE_UNAVAILABLE`. Dispatch waits for a live version before refreshing or claiming work, and it
leaves an open attempt alone if its recorded hash is missing. Restore a needed hash with a
submission that passes admission and produces that hash.
