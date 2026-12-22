# Tries

The owner uses a try to run work on a draft. Boxxy pins the work to the draft's version and uses the
live deployment to schedule it. The owner can start with an empty history or replay an earlier
item's history up to the run they want to repeat. The store keeps the results after the draft
expires. The server tracks expiry and cleanup in memory.

```mermaid
flowchart LR
    Draft[Draft] -->|pins a version| Item[Try item]
    Past[Past item] -->|optional history cut| Item
    Item -->|new attempts| Facts[Attempt facts]
    Facts --> Comparison[Try comparison]
    Draft -->|expires| Hold[Hold open try items]
    Item -->|root ends with no open attempts| Cleanup[Plug-in cleanup]
```

The owner uses a draft as a temporary handle for a built deployment version. They file the root item
for the try. The root item's flow can file child items that share the try.

See [deployment versions](../deployment/versions.md) for how the server accepts and keeps a build,
[flow replay](./flow-replay.md) for how the evaluator reads history and decides what work it wants,
and [scheduling](./scheduling.md) for how the server places that work under live policy.

## Drafts and pinned items

The server accepts `draft.put` only if the host enables drafts and the version passes its checks.
The server checks the cap on unexpired drafts before building because a loaded version stays in
memory after its draft expires. `startServer` takes `maxDrafts` to replace the cap, for a local
install whose tests reach it with a few drafts. When an unexpired draft matches the owner and
version, the server returns that draft with its original deadline on a successful repeat put. Keep
the cap check when the server records the draft because concurrent puts can compete for the last
slot. See [evaluator isolation](../deployment/evaluator-isolation.md) for what the host must
guarantee before it enables drafts.

Before a draft's deadline, the server lists and accepts it for the owner who put it. The server
requires a live version to file a try, even with the draft loaded, because refresh and claims depend
on live policy. `try.file` takes one flat input that lists both forms' parameters at its top level,
so an MCP client shows each one: `type`, `title`, `fields` and an optional `body` file a fresh item,
and `from` and `at` copy a past item. The contract refuses an input that mixes the two forms or
completes neither, and its error names each form's parameters. The server refuses fields that hold a
`body` key before it looks for the live version, as [flow selection and replay](flow-replay.md)
says. The server uses the draft to route the fresh or copied item. Routing can reject the item's
fields or fail to find a route. On a successful filing, the server gives the root its own
`try/<try id>` key. Tries on the same draft share its version and deadline and keep separate
histories.

Child items inherit the parent's pin and try ID. Refresh prefixes child filing keys with the try ID
for storage and refuses to bind an item outside that try, even if it holds the prefixed key. Keep
the prefix at the store boundary so the evaluator sees the filing keys the flow wrote. Run keys stay
as written even when they begin with the try ID.

## Reruns

The store cuts history at the sequence it recorded when it first claimed the selected run key. The
server routes the copy with the past item's current type, title, body and fields. It uses an empty
string when the body is absent. The server then replays that history on the draft without carrying
over open attempts from the past item. A run that was racing the selected run can start again if
replay requests it. Before filing, require a claim in the source and a wanted start at the cut.
Refuse the rerun at the selected key if replay faults, ends the item or cancels the key. The server
sends a replay that passes the evaluator's time limit again, and counts its timeouts with the
route's, as [Flow replay](./flow-replay.md#the-filed-flow) says. That holds for the replays that
follow a session chain back too. When the copy's third timeout comes, the server refuses the rerun
with it.

The store commits the filing and its history together. When the store copies entries, it keeps their
sequence and references to past attempts without writing new facts for them. When the source is a
try, the store strips the old try's prefix from any child completion key that has it. Replay can
then use a recorded child result under the original filing key without creating the child again.

Keep the new step input separate from the worker's recorded starting data. The draft computes the
step input, while the store copies any starting data recorded by the first attempt at the cut.
Dispatch passes those recorded values to starts under the selected key, including retries. When
creating a worktree for the selected repo, the Git workers use the recorded `startCommit` if present
and the remote default branch head otherwise.

The server copies the past item's history without its worker session. If the requested run continues
a session, the server refuses the rerun. To suggest where the session chain starts, the server
follows the chain back, replaying history up to each run's first claim. The server stops if it
revisits a key. If a later replay wants to continue a session that exists only in copied history,
refresh holds the item because starting a fresh session would lose the state the flow asked to carry
forward. See [attempts](./attempts.md) for session continuation.

## Expiry

The server tracks each try's deadline until it writes the expiry or restarts. Track that deadline
separately from draft lookup so a filing accepted before the deadline still expires if it commits
after an expiry pass. In one transaction, the store requests cancellation of open attempts with no
cancellation request and writes a `draft expired` hold with an empty wanted set for the try's open
items, including children. Writing both together keeps a refresh in progress from replacing the hold
with work. Later refreshes honor the stored hold even when a message makes the item stale or the
server restarts. Expiry leaves the item open.

## Comparison

`try.get` reads the root item, its verdict and its facts from one store snapshot, even after the
draft is gone. For a rerun, the server reads the source item's facts from the same snapshot. The
comparison pairs run keys that settled on both items and uses the latest settlement for each key on
each item. A later settlement on the source can change the comparison because the source facts
extend past the history cut. The results for the root reflect its own attempts because copying
entries creates no new settlement facts.

The comparison shows the input from the claim, the outcome or how the attempt ended, and the paths
where paired outcome values differ. It measures time from recorded start to settlement, falling back
to claim time when no start was recorded. See [attempt usage](../records/attempt-usage.md) for the
usage attached to the settlement.

Run `boxxy try get <try> --human` to compare outcomes and durations in seconds. When either run
reports usage, you can compare total input and output tokens too. Under `Changed`, look for the
paths where the outcome values differ. Omit `--human` for JSON lines with the full inputs, usage and
unrounded durations in minutes.

## Cleanup

The server calls plug-ins to clean up once the root item has ended and has no open attempts in the
store. A child can still have open attempts when cleanup starts. The server retries a failing
plug-in on a later pass and remembers which plug-ins succeeded.

Workers receive the try ID so plug-ins can confine external writes. The agent worker instructs the
agent to push under `try/<try id>/` and open draft pull requests labelled `try`. The GitHub merge
job blocks tries. Cleanup scans the configured repos where the GitHub App is installed. It closes
open pull requests with that label and a branch under the prefix in the same repo. It deletes any
remaining branches under the prefix, including those whose workers never opened a pull request. For
a matching pull request, cleanup closes the request only after deleting the branch.

The store keeps the item, history and facts when the server restarts. The server loses the draft and
its pending expiry and cleanup work, so an unwritten hold or unfinished external cleanup does not
resume on restart. It saves no draft version, so a try on a draft gets an error that the version is
gone, and the owner can submit the draft again.
