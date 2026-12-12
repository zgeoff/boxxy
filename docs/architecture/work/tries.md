# Tries

The owner uses a try to run work on a draft. Boxxy pins the work to the draft's version and uses
the live deployment to schedule it. A try can start with an empty history or replay an earlier
item's history up to a run the owner wants to repeat. The store keeps the results after the draft
expires, while the server tracks expiry and cleanup in memory.

```mermaid
flowchart LR
    Draft[Draft] -->|pins a version| Item[Try item]
    Past[Past item] -->|optional history cut| Item
    Item -->|new attempts| Facts[Attempt facts]
    Facts --> Comparison[Try comparison]
    Draft -->|expires| Hold[Hold open try items]
    Item -->|root ends with no open attempts| Cleanup[Plug-in cleanup]
```

A draft is an owner's temporary handle for a built deployment version. The root item is the item
the owner files for the try. Its flow can file child items that share the try.

[Deployment versions](../deployment/versions.md) explains how the server accepts and keeps a build.
[Flow replay](./flow-replay.md) explains how the evaluator reads history and decides what work it
wants. [Scheduling](./scheduling.md) explains how live policy places that work.

## Drafts and pinned items

For `draft.put`, the server requires the host to enable drafts and the version to pass its checks.
It checks the cap on unexpired drafts before building because a loaded version stays in memory
after its draft expires. When an unexpired draft matches the owner and version, a successful repeat
put returns it with its original deadline. Concurrent puts can compete for the last slot, so keep
the cap check when the server records the draft. See
[evaluator isolation](../deployment/evaluator-isolation.md) for what the host must guarantee before
it enables drafts.

Before its deadline, the server lists and accepts a draft for the owner who put it. `try.file`
requires a live version even when the draft is already loaded, because refresh and claims depend
on live policy. The draft routes the fresh or copied item and can refuse its fields or fail to
route it. A successful filing gives the root its own `try/<try id>` key, so several tries on one
draft share the version and deadline and keep separate histories.

Child items inherit the parent's pin and try ID. Refresh prefixes child filing keys with the try ID
for storage and refuses to bind an item outside that try, even if it holds the prefixed key. Keep
the prefix at the store boundary so the evaluator sees the filing keys the flow wrote. Run keys
stay as written even when they begin with the try ID.

## Reruns

The store cuts history at the sequence recorded when it first claimed the selected run key. The
server routes the copy with the past item's current type, title, body and fields, using an empty
string for an absent body, then replays the cut on the draft with no open attempts from the past
item. A run that was racing the selected run can start again if the draft asks for it. Require a
claim in the source and a wanted start at the cut before filing. A draft that faults, ends the item
or cancels the key during that replay cannot file a rerun at the key.

The store commits the filing and its history together. Copied entries keep their sequence and
references to past attempts without writing new facts for those entries. When the source is a try,
the copy strips the old try's prefix from child completion keys that carry it. Replay can then use
a recorded child result under the original filing key without creating the child again.

Keep the new step input separate from the worker's recorded starting data. The draft computes the
step input, while the store copies any starting data recorded by the first attempt at the cut.
Dispatch passes those recorded values to starts under the selected key, including retries. When
creating a worktree for the selected repo, the Git workers use the recorded `startCommit` if
present and the remote default branch head otherwise.

A history copy leaves the past item's worker session behind. If the requested run continues a
session, the server refuses the rerun and traces earlier claim cuts to suggest where the chain
starts. The search stops if it revisits a key. If later replay wants to continue a session that
exists only in copied history, refresh holds the item. Starting a fresh session there would lose
the state the flow asked to carry forward. See [attempts](./attempts.md) for session continuation.

## Expiry

The server tracks the draft's deadline for a try until the expiry write succeeds. Keep that
tracking separate from draft lookup so a filing accepted before the deadline still expires if it
commits after an expiry pass. The store requests cancellation of uncancelled open attempts and
writes a `draft expired` hold with an empty wanted set for open items in that try, including
children, in one transaction. This keeps an in-flight refresh from replacing the hold with work.
Later refreshes honor the stored hold even when a message makes the item stale or the server
restarts.
Expiry leaves the item open.

## Comparison

`try.get` reads the root item, its verdict and its facts from one store snapshot, even after the
draft is gone. A rerun reads the source item's facts in that snapshot as well. The comparison uses
the latest settlement per run key and pairs keys that settled on both items. A later settlement
on the source can change the comparison because the facts extend past the history cut. Copied
entries carry no new settlement facts, so the results reflect attempts on the root itself.

The comparison shows the input from the claim, the outcome or how the attempt ended, and the paths
where paired outcome values differ. It measures time from recorded start to settlement, falling
back to claim time when no start was recorded. See [attempt usage](../records/attempt-usage.md) for
the usage attached to the settlement.

## Cleanup

The server lets plug-ins clean up once the root item has ended and has no open attempts in the
store. A child can still have open attempts when cleanup starts. The server retries a failing
plug-in on a later pass and remembers which plug-ins succeeded.

Workers receive the try ID so plug-ins can confine external writes. The agent worker tells the
agent to push under `try/<try id>/` and open draft pull requests labelled `try`. The GitHub merge
job blocks tries. Cleanup scans the configured repos where the GitHub App is installed. It closes
open pull requests it finds with that label and a branch under the prefix in the same repo. It
deletes remaining branches by prefix alone, so it finds branches whose workers never opened a
pull request. For a matching pull request, cleanup deletes the branch before closing the request,
so a failed delete skips the close.

The store keeps the item, history and facts when the server restarts. The server loses the draft
and its pending expiry and cleanup work, so an unwritten hold or unfinished external cleanup does
not resume on restart.
