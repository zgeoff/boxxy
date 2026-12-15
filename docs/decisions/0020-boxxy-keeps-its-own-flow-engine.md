# 0020: boxxy keeps its own flow engine

- Date: 2026-12-08
- Updated: 2026-12-09
- Decided by: the owner
- Status: decided

## Decision

boxxy runs flows on its own engine. boxxy [re-evaluates a flow](../architecture/work/flow-replay.md)
by rerunning it with the item's stored history. When writing a flow, use TypeScript's `await` to
wait for work that boxxy manages. On replay, the engine checks each effect against the history at
that effect's key. The worker handles the agent's turns and tool calls. Use generators only if
the engine cannot tell whether a flow is waiting on a handle or still working.

## Why

boxxy manages the queue, work claims, limits, and item history. boxxy runs flows itself so it can
use the same records to decide what work is ready and what a worker can claim. In each deployment,
set the order in which boxxy offers ready work.

## Rejected alternatives

| Option | Why not |
| --- | --- |
| Temporal as the flow engine | boxxy would depend on a separate service and still need to keep its own queue, claims, and history. |
| Restate as the flow engine | boxxy would depend on a separate server that also records each flow's progress. |
| DBOS as the flow engine | Forks repeat writes in tries. Queues use integer priorities. DBOS has no outbox, requires Postgres in TypeScript and recovers only the running version, which prevents running a draft beside live. |
| pi-durable as the flow engine | pi-durable records turns within an agent session. boxxy needs to coordinate work across items and workers. |
| Generators as the main way to write flows | Flow authors would have to use `yield` for replay, which makes it harder to preserve the type of each step's result. |
