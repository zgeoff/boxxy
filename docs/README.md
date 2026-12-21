# boxxy documentation

## Architecture

- Follow a request through the processes, stores and background passes that
  [run work in boxxy](./architecture/overview.md).
- Find caller identity, read and write scopes, and delegated calls under
  [access control](./architecture/system/access-control.md).
- See how boxxy hashes, admits and keeps
  [deployment versions](./architecture/deployment/versions.md), and how it loads them again after a
  restart.
- Read what deployment code can access, how the server handles evaluator failures and what the host
  must isolate for drafts in
  [evaluator isolation](./architecture/deployment/evaluator-isolation.md).
- See how boxxy picks a flow at filing, [replays history](./architecture/work/flow-replay.md) for
  verdicts and intents, and rejects stale results.
- Find placement, claim order, pool backoff and seat reservations under
  [scheduling](./architecture/work/scheduling.md).
- Follow [attempts](./architecture/work/attempts.md) through claims, uncertain starts, settlements,
  cancellation, retries and session resumption.
- See how boxxy pins work to a draft, reruns it with copied history and recorded inputs, and handles
  [try expiry, comparison and cleanup](./architecture/work/tries.md).
- See how a plug-in's feed hands events to the live deployment's
  [item sources](./architecture/work/item-sources.md), which file items from them.
- See how boxxy links [facts](./architecture/records/facts-and-delivery.md) to history and changes,
  and how sinks and reporters track progress and retry.
- Trace [attempt usage](./architecture/records/attempt-usage.md) from worker readings and resumed
  sessions to settlement facts and try comparisons.

## Decisions

- [Claims live in the boxxy store](./decisions/0001-claims-live-in-the-boxxy-store.md).
- [One fresh session per run](./decisions/0002-one-fresh-session-per-run.md).
- [Keep deployments in Git and record actions on items as facts](./decisions/0003-deployment-in-git-levers-as-facts.md).
- [Use the deployment's sort keys to order runs](./decisions/0004-ordering-is-data-over-named-signals.md).
- [The core stays generic](./decisions/0005-the-core-stays-generic.md).
- [The worker reports token totals using OpenTelemetry’s names](./decisions/0007-the-worker-reports-spend.md).
- [A step's typed outcome holds what only the agent knows](./decisions/0009-outcomes-hold-what-only-the-agent-knows.md).
- [Link attempts to pull requests and commits](./decisions/0012-link-attempts-by-outcome-and-record.md).
- [One write path per fact](./decisions/0013-one-write-path-per-fact.md).
- [Adopt the newest shared stack](./decisions/0015-stack.md).
- [The workspace layout](./decisions/0016-layout.md).
- [Named limits cap running work](./decisions/0017-named-limits-cap-running-work.md).
- [A public OAuth endpoint for the owner's MCP tools](./decisions/0018-public-owner-mcp.md).
- [Operators set credential scope in the server config](./decisions/0019-credential-scope-in-server-config.md).
- [boxxy keeps its own flow engine](./decisions/0020-boxxy-keeps-its-own-flow-engine.md).
- [Server middleware names and checks each caller](./decisions/0021-server-middleware-names-and-checks-callers.md).
- [A feed resends, and the server keeps no queue of events](./decisions/0022-a-feed-resends-and-the-server-keeps-no-queue.md).
