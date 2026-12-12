# boxxy documentation

## Architecture

- Follow a request through the processes, stores and background passes that [run work in boxxy](./architecture/overview.md).
- Find caller identity, read and write scopes, and delegated calls under [access control](./architecture/system/access-control.md).
- See how boxxy hashes, admits and keeps [deployment versions](./architecture/deployment/versions.md) in memory.
- Read what deployment code can access, how the server handles evaluator failures and what the host must isolate for drafts in [evaluator isolation](./architecture/deployment/evaluator-isolation.md).
- See how boxxy picks a flow at filing, [replays history](./architecture/work/flow-replay.md) for verdicts and intents, and rejects stale results.
- Find placement, claim order, pool backoff and seat reservations under [scheduling](./architecture/work/scheduling.md).
- Follow [attempts](./architecture/work/attempts.md) through claims, uncertain starts, settlements, cancellation, retries and session resumption.
- See how boxxy pins work to a draft, reruns it with copied history and recorded inputs, and handles [try expiry, comparison and cleanup](./architecture/work/tries.md).
- See how boxxy links [facts](./architecture/records/facts-and-delivery.md) to history and changes, and how sinks and reporters track progress and retry.
- Trace [attempt usage](./architecture/records/attempt-usage.md) from worker readings and resumed sessions to settlement facts and try comparisons.
