# Deployment versions

boxxy identifies a deployment version by a hash of its executable bundle and the source text it keeps for recipes. The server checks each version against its hosted plug-ins and any live contracts before admitting it. A passing commit submission makes that version live, while a passing draft submission can give a try a version to pin. The server keeps admitted versions in memory so work that names a hash can still use it after the live version changes.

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

A recipe tells boxxy how to run a step on a worker. Live contracts include the schemas for outcomes and messages that boxxy records in item history. A try is a test item that runs on a draft's version.

[Evaluator isolation](./evaluator-isolation.md) covers what deployment code can access and when the host can accept drafts. [Tries](../work/tries.md) covers pinning, expiry and cleanup.

## Build and version hashes

When bundling succeeds, `boxxy build` and `boxxy check` report the hash of the bundle bytes. The server shares that build code and uses its configured plug-in declaration entries with the Bun bundler. The Bun bundler resolves imports from deployment source only to the supplied source, allowed plug-in declarations and the evaluator's shared libraries. The same source can yield a different bundle hash if the local and server builds resolve different plug-in declarations.

The server hashes the bundle hash together with the sorted paths and decoded text of the files that recipes declare through their worker settings schemas. A recipe can name a directory, in which case the server takes the files beneath it from the supplied source. It refuses a missing path before retaining the version. Build attempt requests from the version's retained text. Changing a referenced file's decoded text in the submission changes the server's hash even when the bundle bytes stay the same.

`versions.put` takes a commit label and source text. The server builds the submitted text without looking up the label in Git. Both `versions.put` and `draft.put` derive the version hash from the content alone.

## Admission and live contracts

`boxxy check` treats the deployment's declared plug-ins as installed and has no live contracts to compare. For admission, the evaluator checks what the server hosts, by worker, function, process or reporter name. A process counts as installed when the plug-in that supplies it also hosts the process worker. After the evaluator accepts the declarations, the first server plug-in that declares the recipe's worker, function or process can refuse the recipe.

The declaration check catches duplicate declarations, invalid plug-in settings and unbound reports. To extend a plug-in step, declare a step with the same name whose input and outcome JSON Schemas pass the base contract check. Recipes and flows resolve to the extended step by name, including recipes and flows that came from the plug-in. The check compares item fields with the input of a directly assigned flow and tests potential pool matches for declared step and recipe pairs. A passing check leaves route decisions and ordering to runtime.

The server serializes commit and draft admission so a submission compares against the latest accepted commit, even when puts overlap. Until the server accepts a commit after startup, it has no live contracts to compare. For each step or flow the submission keeps by name, the server compares the output schemas of declared outcomes and incoming messages. Keep those schemas able to describe values already in history. In those schemas, add optional fields without defaults because history can lack those fields. The server refuses a removed outcome or message on a retained step or flow. Dropping the whole step or flow falls outside the comparison. The server compares the JSON Schema it can derive from the declarations, so a pass covers only what that representation expresses.

## Versions in memory

The server keeps a manifest of checked declarations, the recipe files and an evaluator handle per admitted hash. After a submission passes admission, the server reuses any entry it holds for the resulting hash. A commit submission can make an already retained draft version live. Replacing the live version or expiring a draft registration leaves its version in memory. The draft limit counts unexpired registrations. If the last slot fills while a draft is building, registration can fail after the server has retained its version.

Ordinary items use the live version during evaluation. A try uses the version at its pinned hash during evaluation, and an attempt uses its recorded version. A restart clears the version table and the live reference. Calls that need a missing version return `SERVICE_UNAVAILABLE`. Dispatch waits for a live version before refreshing or claiming work, and it leaves an open attempt alone if its recorded hash is missing. Restore a needed hash with a submission that passes admission and produces that hash.
