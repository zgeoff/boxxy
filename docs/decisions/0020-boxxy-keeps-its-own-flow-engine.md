# 0020: boxxy keeps its own flow engine

Date: 2026-12-08
Updated: 2026-12-09

## Decision

boxxy runs flows on its own engine, which re-evaluates each flow from the item's stored history.

- A flow is a plain async function. The author writes `await build.start(...)`, and the engine owns
  every promise a handle returns, the way Temporal's TypeScript workflows run.
- On every evaluation, the engine checks each effect the flow asks for against what the history
  holds under its key, and faults a key that names another effect.
- An agent's own loop of turns and tool calls belongs to its worker. The engine sees one attempt and
  its outcome, never a turn. A durable agent loop, such as pi-durable, can run behind the worker
  port.
- A generator form of a flow is the fallback, used only when the engine can't tell a flow that
  waits on a handle from one that is still working.

## Rejected alternatives

| Option                                     | Why not                                                                                                                       |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Temporal as the flow engine                | a cluster to run beside boxxy, and boxxy still owns the queue, the claim and the history that Temporal would duplicate          |
| Restate as the flow engine                 | another server in the path of every step, holding a second copy of the state the store already holds                          |
| DBOS as the flow engine                    | its fork re-runs a workflow's steps for real, so a try's writes repeat; its queues order by integer priority, not a sort key the deployment computes; it keeps no outbox of what happened; its TypeScript SDK runs on Postgres only, and recovers only workflows of the running app version, so a draft can't run beside the live version |
| pi-durable as the flow engine              | it makes an agent's turns durable inside one session, which is the worker's job; it has no items, keys or limits               |
| generators as the main form of a flow      | every author sees the replay in `yield`, and the type of each result is lost at the `yield`                                     |

## Why

The queue, the claim, the limits and an item's history are boxxy's own job, and an outside engine
would hold a second copy of each. A flow's whole state is its history, so replaying it needs no
more than running the function again over that history. Writing the flow with `await` keeps it
ordinary TypeScript for the author, and the key check catches a flow whose code drifted from what it
did before.
