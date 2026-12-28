# Attempts

Dispatch claims a run before asking a worker to start it, so the store can account for the attempt
while the worker call is in flight. The store owns the claim and records how it ends. The worker
owns execution and responds by attempt ID, even before dispatch knows the session ID. Replay sees
settlements in the item's history and can request a returned run again.

Follow an attempt from the claim through outcome parsing.

```mermaid
flowchart LR
    W[Wanted run] -->|Claim| S[Starting]
    S -->|Start acknowledged| R[Running]
    S -->|Start answer unknown| U[Reconciling]
    U -->|Same attempt, start acknowledged| R
    R -->|Accept done reading| C[Closing]
    U -->|Accept done reading at or past the deadline| C
    C -->|Parse outcome| E[Settled]
```

A run is work a flow requests under a key on one item. A wanted run is a request ready for dispatch
to consider. An attempt is one claim of that run. A session ID is the worker's name for the
execution context, which an agent worker can reuse across attempts.

See [flow replay](./flow-replay.md) for why a flow wants a run and [scheduling](./scheduling.md) for
which wanted run receives seats. See [deployment versions](../deployment/versions.md) for which
versions the server keeps. See [tries](./tries.md#reruns) for how reruns recompute step input and
reuse the worker's start data. See [attempt usage](../records/attempt-usage.md) for how the worker
accounts for work in a resumed session.

## Claims and worker calls

Dispatch claims a run in one transaction. It creates the `starting` attempt, reserves its seats,
removes the wanted run, and records `attempt.claimed`. If dispatch is interrupted after the claim,
before or during start, a later tick can pick up the attempt. Keep worker calls outside the claim
transaction. Run one dispatch pass at a time per loop so two passes cannot drive the same attempt
concurrently.

Use the claimed version for the recipe, worker settings, files, timeout, and outcome schemas
throughout the attempt. Dispatch rebuilds the start request with the stored run input and the item's
current context. If the server has not loaded the claimed version, dispatch
[returns the attempt](#returning-an-attempt-whose-version-the-server-lost), or leaves it where it is
while no version is live. If a tick throws, dispatch logs the error and moves on to the other
attempts. Dispatch waits at most a minute for a worker's answer to any call, so a call that never
answers delays one pass and never stops dispatch. It makes no second call of that kind for the
attempt until the first one ends, and a later tick uses an answer that comes late. When a read fails
or gives no answer, dispatch still stops an attempt that is cancelled or past its timeout.

## Uncertain starts

Use the attempt ID as the start's idempotency key. If the worker still knows that ID, return the
original answer when dispatch repeats the start. Launch the work only once for as long as the worker
knows that ID. When dispatch accepts the answer, it saves the session and the worker's start record
with `attempt.started`. The built-in workers keep their live attempt state in memory. After a host
restart, a read can report `gone` even if the agent's session record and worktree still exist.

When the worker reports an unknown start, or gives no answer within the minute, dispatch keeps the
seats and reads the same attempt. Before the deadline, dispatch repeats the start of an uncancelled
attempt during reconciliation to recover the session and start record. It does this even after a
result. If the worker has no trace of the attempt, repeating the start can launch it under the same
ID. Dispatch measures the timeout from the claim until a tick records the start, then from that
tick. At or past the deadline, dispatch asks the worker to stop an attempt reported as going or a
reconciling attempt reported as gone. Dispatch can still end the attempt based on a terminal reading
after the deadline, even if it never recovered the start record.

A start can answer after its attempt has ended, for example after a cancel. Dispatch then stores the
session, asks the worker to stop it, and asks again on each pass until the stop succeeds. When a
`not-now` return ended the attempt, the run's next attempt can still
[carry on that session](#agent-sessions). When the item has ended, dispatch forgets that session
too. Dispatch keeps an unanswered start in memory only. When the server restarts before the start
answers, dispatch never learns the session, and the agent works until its own turn ends. The log
names each attempt whose start gave no answer in time, so the owner can find the agent on the
worker's host and stop it.

## Settlements and returns

Before parsing an accepted `done` reading under the claimed step's outcome schema, dispatch writes
`closing`. Parse outside the store transaction because parsing runs deployment code. If no cancel
has committed, dispatch settles with the parsed value or records a failed settlement if it rejects
the outcome or value. If parsing is interrupted, dispatch reads the attempt from the worker again on
a later tick. If the worker no longer has the attempt, dispatch can return it as lost.

Dispatch commits the attempt's end, releases its seats, and records the corresponding fact in one
transaction. When dispatch settles an attempt, it appends an `attempt` entry to the item's history.
When dispatch returns an attempt, it records the reason on the attempt and marks the item stale, so
replay sees the return without an attempt result. If no cancel has committed, dispatch returns the
attempt and backs off the pool when the worker answers `not-now`, as a refused start or as a reading
of an attempt it took. Dispatch skips backoff when it returns a lost attempt. On other start
refusals, such as a missing process or failed worktree setup, dispatch fails an uncancelled attempt.

A worker answers `not-now` only for a condition of its host or its account that stops every run
alike and passes without a change to the run, such as a full host or an account at its usage limit.
For anything about one run, the worker refuses the start with `other` or gives a `failed` reading. A
`not-now` about one bad run would back off the pool for every other run in it, and dispatch would
start the bad run again with no cap. Dispatch stores the worker's reason for people to read and
never branches on it, so the core stays unaware of what limits a worker.

## Cancellation and retry

Give `run.cancel` or `run.retry` an item and a run key. Both calls require a live version and refuse
a missing or ended item. To cancel, the key must have a wanted run or an open attempt. If the item
is open and the key has no wanted run, you can cancel an already marked open attempt again without
adding a history entry. Once the key has neither a wanted run nor an open attempt, cancel returns
`run_not_found`.

Dispatch can record a cancel at the owner's or the flow's request, or when the item ends. In one
transaction, dispatch removes the wanted run and appends the cancel to history with `run.cancelled`.
For an open attempt, dispatch counts the cancel when it follows the claim in history. If dispatch
sees a cancel mark at the start of a tick, it asks the worker to stop even without a start answer.
Read the attempt again in the end transaction so a cancel that commits first takes precedence over a
concurrent result or return. A settlement that commits first stands. Keep the seats until dispatch
commits the attempt's end.

Replay counts settlements without a kept result toward `attempts` and counts lost attempts against a
configured `returnedMax`. Once a key's lost attempts reach `returnedMax`, replay stops wanting the
run. A `not-now` return leaves the count as it was, so an outage of any length never uses up a key.
When the flow returns no verdict and has nothing else to wait for, replay holds the item on its
first used-up key, as [flow replay](./flow-replay.md#verdicts-and-intents) says. When lost attempts
used up the key, the hold reads `returns used up: lost`. See
[scheduling](./scheduling.md#claim-order) for the reason that `item.why` shows while the run still
waits.

To retry a run, you need a stored hold on its key: replay holds on a used-up key, and a flow holds
on the key it names with `hold(reason, { retry: key })`. In a flow, name the key when a person can
fix what caused its result, such as a merge that a repo setting refused. Replay faults with
`retry-without-result` when the named key's run holds no kept result, such as a key the flow never
started or a run still going. `run.retry` returns `key_not_used_up` for a known key without an
eligible hold and `run_not_found` for an unknown key. A retry resets both budgets, keeps earlier
attempts, and sets aside the key's kept result. If replay wants the run again, the run gets a new
wanted time when it enters the queue. Check history and returns as well as the verdict, because an
old hold can remain visible after the owner reopens the key.

## Agent sessions

An agent run normally starts a fresh session. An attempt picks up an earlier session in two cases:
the worker took the run back part way through, or the flow names an earlier run with `continues`.

When a `not-now` return ends an attempt that has a session, the run's next attempt carries on that
session, so the work done before the return is kept. Dispatch asks for this only when the worker
supports resuming and both attempts name the same worker and function. A `not-now` return with no
session, such as a refused start, changes nothing: the store looks past it to the attempt before.
When that attempt ended any other way, or a person has retried the run since, the run has no session
of its own to carry on. The run's own session comes before the one its flow names, because the
returned attempt had already picked that one up. The store reads all of this from the attempts it
keeps, so a server restart changes nothing.

When replay validates a start with `continues`, it requires a worker that supports resuming and a
key already bound to the same step. Replay accepts a predecessor that is still running. When
dispatch reads the attempt, the store looks up the newest attempt under the named key on the same
item. If the newest attempt has no session, use no session from an older attempt.

The agent host resumes only when it has the prior session ID and can find the session record and
original worktree for the same repo. The host can reuse the first worktree across continuations, and
each claim keeps its own attempt ID. If dispatch supplies a predecessor and the host cannot reuse
its session, the host records `fresh: 'true'` when it starts a fresh session successfully. When a
copy requests a continuation, dispatch holds the copy if the run's latest settlement was copied and
the run has no open attempt on the copy.

The host rechecks the installed agent's permissions for the step, tools, and repo before starting or
resuming. When you accept a deployment, you cannot check the repo of a future run or guarantee that
the host's settings will still match. Keep the start checks on the resume path because permission to
run again depends on those checks even when the session is on disk.

## Returning an attempt whose version the server lost

The server stores each version that an open attempt was claimed under and loads it again at start,
as [deployment versions](../deployment/versions.md#loading-again-after-a-restart) says. An open
attempt can still have no loaded version, for example when a server upgrade removed a plug-in that
the version needs.

When a live version exists and the attempt's own version is not loaded, dispatch asks the attempt's
worker to stop the attempt. It finds the worker from the worker and function stored on the attempt,
as the forget pass does, and waits at most a minute for the answer. When the stop fails or times
out, dispatch logs the failure and keeps the attempt open with its seats held, because the run may
still be going. A later pass asks again, but never while an earlier stop of the attempt has not
answered, and a stop that answers after its deadline counts on the next pass. When no hosted worker
can stop the attempt, dispatch logs that and returns it.

Once the worker answers the stop, dispatch returns the attempt with the reason `lost`, through the
same write as every other return: the seats are freed, the item counts as changed so replay wants
the run again, and the lost attempt counts against the recipe's `returnedMax`. The pool takes no
backoff. The log line and the `attempt.returned` fact both name the attempt's version hash. The work
the attempt did may run again. When a cancel committed under the attempt's key, the attempt settles
as `cancelled`.

With no live version, dispatch leaves the attempt alone. The server may still be waiting for its
first put, and a return would throw away work that a later put of the version can carry on.

## Forgetting attempts

Dispatch asks an attempt's worker to forget it once nothing can continue its session. The worker
then frees what it kept for the attempt, such as a session, a worktree or a host, and any work left
only there is lost.

- Once an item has ended and none of its attempts is still open, dispatch forgets every attempt of
  the item. It waits for all of them, because continuations share one session and worktree, and an
  item's end only cancels the attempts still going.
- Before then, dispatch forgets a closed attempt when a newer attempt of the same run replaces it,
  because a later run continues only the newest. It keeps the attempt when its run continues another
  run, or when another run continues its run, because they can share a session. It keeps an attempt
  that a `not-now` return ended too, because a later attempt of the run can carry on its session. It
  forgets a start that the worker refused with `not-now`, which has no session.

Each dispatch pass forgets after its ticks, even with no live version. Dispatch stores the worker
and the worker's function with each claim, so it finds the worker without the claimed version.
Dispatch calls the worker outside any store transaction, then marks the attempt forgotten when the
worker answers `forgotten` or `absent`. The store keeps every attempt still to forget, so dispatch
forgets an item that ended before a restart. When all the item's attempts had closed by the restart,
the first pass after it asks their workers to forget them. When one was still open, dispatch moves
that attempt on once the server has loaded the attempt's claimed version again, as
[Claims and worker calls](#claims-and-worker-calls) says, or returns it when that version failed to
load, so the item's forget waits for that tick. When the server stops between the worker's answer
and the mark, the next pass calls the worker again, and the worker answers `absent`.

When the call throws or no plug-in hosts the stored worker, dispatch stores the failure on the
attempt, and a later pass calls the worker again. When the worker gives no answer within a minute,
dispatch stores that failure too and moves on, so a worker that never answers delays one pass but
never stops dispatch. Dispatch leaves that call waiting and starts no second call for the attempt
until the first one ends. When the worker answers late, dispatch marks the attempt forgotten, and
when the call fails late, a later pass calls the worker again. A server that shuts down waits a
limited time for the late answers and their marks, because its store closes next. It logs each mark
it leaves unfinished, and after the restart a pass calls that worker again. The server logs a
failure once, and again only when its text changes. For an attempt claimed before the store kept its
worker, dispatch reads the worker from the attempt's `attempt.claimed` fact. When that fact is
missing, the attempt's forget fails on every pass.
