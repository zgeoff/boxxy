# Attempt lifecycle

An attempt is one try at one phase of one item. The runner claims it, starts its agent session
through atc, reads that session on every tick, and finally settles the attempt as succeeded or
failed. An attempt ends on a close-out, on a time bound, when its session is lost, or on one of the
other failures in [settle](#settle), and never just because the agent's turn ended: agents end turns
to wait for CI or a scheduled wakeup. The attempt keeps the lease on its phase until its session has
stopped, so two sessions never work the same phase of an item. It keeps its seats too, except while
it sleeps. Only two kinds of attempt settle before their session has stopped: one whose stop atc
keeps refusing, and one whose spawn never produced a session. Each settles after a give-up time
([giving up](#stopping-a-session-and-giving-up)). Read this doc before you change how the runner
reads sessions, puts them to sleep, wakes them or settles them.

[The pipeline](./pipeline.md) covers what an outcome does to the item.
[Agent sessions](./sessions.md) covers the session itself: keeping it for rework, cleaning it up,
and the atc adapter. [Close-outs](./close-outs.md) covers each phase kind's close-out, and the
[job attempts design](../../design/boxxy/review-and-merge.md#job-attempts) covers attempts with no
session, such as a merge. The [overview](../overview.md#terms) defines the shared terms.

## The states

```mermaid
stateDiagram-v2
  [*] --> starting: claimed
  starting --> running: started
  starting --> reconciling: spawn-unanswered
  reconciling --> running: started
  running --> sleeping: slept
  running --> waking: dropped
  sleeping --> waking: woken
  waking --> running: resumed
  waking --> sleeping: wake-refused
  starting --> closing: item-closed
  running --> closing: closed-out, timed-out, stalled, usage-limited, item-closed, skill-missing
  closing --> succeeded: settled
  closing --> failed: settled
  starting --> failed: settled
  sleeping --> failed: settled
```

The diagram shows the common moves; the attempt machine in the dispatch module holds every move and
the rows and facts each one writes.

- **`reconciling`** means the spawn call got no answer. The spawn may still have landed, so the
  runner looks for the session by its spawn name before it tries again.
- **`dropped`** means the session ended while boxxy had not asked it to sleep, such as when the host
  restarts. The attempt moves to `waking` with its seats and lease, and the runner resumes the
  session ([resuming a dropped session](#resuming-a-dropped-session)).
- **`wake-refused`** means atc had no room for the wake. The attempt sleeps again and keeps its wake
  request ([capacity](./sessions.md#capacity-and-the-usage-limit)).
- **`closing`** means boxxy has decided the attempt is over but its session may still run. The
  attempt settles once the session has stopped. When a runner event or `item.close` moved it to
  `closing`, it settles with the failure that event names (`usage-limited` gives `usage-limit`),
  even when it holds a close-out. Otherwise it settles by its close-out.

An attempt takes its seats at the claim, gives them back when it sleeps, takes them again at the
wake, and gives them back at the settle; `closing` keeps them, and so does a drop. At the wake it
takes its seats before the session resumes. For a session the owner revived, it takes them over its
limits when no seat comes free in time. From claim to settle it also holds the lease on its item and
phase, a store row that lets only one attempt at a time run that phase.

## Two writers, one attempt

The runner and a close-out call can change the same attempt at the same moment. Every write to a
claimed attempt, its session rows or its seats therefore goes through one builder in the dispatch
module, which runs the attempt machine as a pure function, and a repo test fails when any other code
in that module writes them. The one other writer is the builder of a
[skipped attempt](#skipped-attempts), which the same test names. The store refuses a change when the
stored row differs from the row the builder read: its state, every column the machine's guards read,
and the version counters on the lease and the seats. The seat counter goes up at each wake. The
refused caller reads again on the next tick.

The runner decides each action from a row it read before the session reading, so it adds a check of
its own. Inside the store's write lock it writes nothing when the row has changed on a guard column,
and an action that calls atc first (a respawn, a resume or a stop) reads the row again just before
the call. The atc call runs outside the lock, so this narrows the race without closing it. A move
that records atc's answer, such as `started`, skips the runner's check, and the machine refuses it
when the answer no longer fits the attempt's state.

## What the runner does with each reading

On each tick the runner reads every live attempt's session as `running`, `suspended`, `ended` or
`absent`, and one pure table maps the reading and the attempt's state to an action:

| Reading   | starting, reconciling | running                  | sleeping                 | waking                   | closing |
| --------- | --------------------- | ------------------------ | ------------------------ | ------------------------ | ------- |
| running   | move to running       | check the bounds         | request the wake         | move to running          | stop    |
| suspended | sleep                 | sleep                    | nothing                  | resume                   | settle  |
| ended     | settle                | drop                     | nothing                  | resume                   | settle  |
| absent    | send the spawn again  | settle as `session-lost` | settle as `session-lost` | settle as `session-lost` | settle  |

Time limits change some cells. An absent session settles as `spawn-lost` once a starting attempt has
waited a fixed time. A `suspended` or `ended` reading on a waking attempt resumes the session only
when its backoff allows, and settles the attempt as `resume-lost` once the rules' resume time has
passed ([resuming a dropped session](#resuming-a-dropped-session)). An `ended` reading on a running
attempt that boxxy asked to sleep records the sleep, and one on an attempt that has dropped the most
times the rules allow settles it. A running session on a sleeping attempt can wake it over its
limits ([sleep and wake](#sleep-and-wake)).

These rules explain the less obvious cells:

- **atc's `done` reads as running.** It means the turn ended and the session waits for a prompt,
  which is not an end in either design mode.
- **`ended` on a running attempt is a drop, not a settle.** The host can read a session as ended
  while it restarts, though the session and its work survive on the host's disk. boxxy waits for the
  host before it gives up on the work.
- **`ended` on a sleeping attempt moves nothing,** because a session on a local machine reads as
  ended once boxxy suspends it. It still records atc's exit text in the attempt's `exitDetail`. A
  session that truly ended while asleep fails at the wake as `resume-lost`.
- **A host can sleep on its own,** whether a local machine or an imp. The reading then shows
  `suspended`, and boxxy records the sleep and requests the wake at once.
- **boxxy never puts a session to sleep before atc reports its agent session ID,** because atc can't
  revive a session that stopped before atc captured the ID.

### The bounds on a running attempt

A running attempt whose session runs stays as it is until it passes a bound. The pipeline step sets
`timeoutMinutes`, and the rules file's `sleep` block sets the four `after…Minutes` settings, of
which only `afterSilentMinutes` has a default. boxxy checks the bounds in this order and acts on the
first one passed. The `recovery` block of the same file sets how long boxxy keeps trying to bring
back a session that dropped ([resuming a dropped session](#resuming-a-dropped-session)):

| Design mode | Bound                                                                                | Past it                        |
| ----------- | ------------------------------------------------------------------------------------ | ------------------------------ |
| both        | the reading carries a reset time for the account's usage limit                       | stop, and settle `usage-limit` |
| agent       | `timeoutMinutes` since the start or the latest wake                                  | stop, and settle `timed-out`   |
| attended    | the session has waited for the owner for `afterIdleMinutes`                          | sleep                          |
| agent       | no activity for `afterSilentMinutes` since its last activity, start or wake          | stop, and settle `stalled`     |
| attended    | the owner hasn't attached for `afterUnattendedMinutes`, while the agent stays active | sleep, even when active        |

boxxy never puts an agent-mode session to sleep, because a sleep cancels the agent's scheduled
wakeup and no owner is there to wake it. That holds even when the session asks for input, since
Claude Code sends its idle notice after every turn end and atc reads that as a request for input.
boxxy therefore never puts a silent agent-mode session to sleep: it stops it at the first bound it
hits, which is the usage limit, `timeoutMinutes` or `afterSilentMinutes`.

An attended session counts as waiting for the owner when it asks for input, when its turn has ended,
when it has done nothing since a wake, or once it has been quiet for `afterQuietMinutes`. The
`afterIdleMinutes` wait runs from its last activity, or from the wake when it did nothing since.

atc counts only the agent's hook events as activity, such as the end of a turn, and never a tool
call. A turn the agent starts for a scheduled wakeup or a finished background task therefore shows
its activity when it ends. A scheduled wakeup can wait longer than the default `afterSilentMinutes`,
so the example prompts tell the agent to wake more often than that. An active attended session has
no bound when the rules file leaves `afterUnattendedMinutes` unset, or when the owner keeps coming
back within each `afterUnattendedMinutes`. The atc worker never reports a usage limit, so the first
row never fires with it; dispatch keeps the row for a worker kind that reports a reset time
([capacity](./sessions.md#capacity-and-the-usage-limit)).

## Sleep and wake

boxxy puts a session to sleep only in attended mode, and only at a bound. The sleep takes three
steps, and the seats go last:

1. boxxy marks the attempt as asked to sleep, in one change, before any call to atc.
2. boxxy asks atc to suspend the session. The worker refuses when the session showed activity since
   boxxy judged it idle. At the unattended bound it suspends the session anyway.
3. boxxy records the sleep and gives back the seats. A refusal clears the mark instead.

A crash or an unknown answer can stop the sleep between steps, and the next reading finishes it: a
running reading clears the mark, and a suspended or ended one records the sleep. A close-out that
lands between the request and the suspend moves the attempt to `closing`.

A wake starts as a wake request, from the owner running `boxxy item wake <item>`, from a reading
that shows the session running while the attempt sleeps (the owner revived it in atc), or from a
reading that shows it suspended when boxxy never asked (the host slept). Each claim takes requested
wakes before any new work. It takes the attempt's seats first, and only then does boxxy resume the
session; a session the owner already revived keeps running. When the owner revived the session and
no seat comes free within a fixed time, the attempt wakes over its limits, because the session
already runs. A session that is still suspended sleeps until a seat frees. After an over-limit wake,
boxxy claims no new work under those limits until their counts are back at or under the maximum.

## Resuming a dropped session

A running attempt whose session reads `ended`, with no sleep asked, moves to `waking` and records
the time of the drop. A `suspended` or `ended` reading of a waking attempt then asks the worker to
resume the session, whether the attempt dropped or woke from sleep. A `running` reading moves it to
running again, and the drop leaves no failure.

The pace comes from the `resume` block inside the rules file's optional `recovery` block. Every key
in `recovery`, here and in its `hostUnavailable` and `capacity` blocks below, is a positive integer
of no more than a week of minutes or seconds, and a `firstWaitSeconds` can't exceed its
`maxWaitSeconds`. The keys of `recovery.resume`:

| Key                | Default | Meaning                                                                                         |
| ------------------ | ------- | ----------------------------------------------------------------------------------------------- |
| `giveUpMinutes`    | 10      | the attempt settles as `resume-lost` this long after its drop, or, with no drop, after its wake |
| `firstWaitSeconds` | 5       | the wait before the second try; each later wait doubles                                         |
| `maxWaitSeconds`   | 60      | the longest wait between two tries                                                              |
| `maxPerAttempt`    | 3       | how many times one attempt may drop and be resumed                                              |

The first try comes at once: the tick that reads the drop makes it, and the claim that wakes a
sleeping attempt makes the first try of that wake. The runner marks each try on the attempt row
before it calls atc, so a call that fails or times out still spaces the next one, and a reading
taken before the next try is due does nothing. A second application of the same due try finds the
marked row and makes no call. An attempt that has dropped `maxPerAttempt` times settles on its next
`ended` reading as it did before the drop existed, with `closeout-missing`, so a session that keeps
exiting can't loop. The dispatch module reads these values from the rules of each tick, so a reload
applies to the next reading. boxxy forgets a session only after its attempt settles, so a waking
attempt keeps its session ([cleanup](./sessions.md#cleanup)).

A resume that atc refuses for capacity sleeps the attempt again with its wake request, as a refused
wake does ([capacity](./sessions.md#capacity-and-the-usage-limit)). The sleep keeps the time of the
drop, so the give-up time still counts from the drop: a refusal for capacity at or after it settles
the attempt as `resume-lost`, and a resume that works clears the drop time.

## Close-outs and their limits

An agent sends its close-out with `attempt.closeOut`, the one procedure for every phase. The first
matching case decides the answer:

| Case                                                                          | Answer                        | The attempt        |
| ----------------------------------------------------------------------------- | ----------------------------- | ------------------ |
| the calling session has no attempt, or its attempt holds another caller       | refused, `no-attempt`         | none               |
| the call is for an attempt that isn't the session's current one, or has ended | refused, `not-current`        | unchanged          |
| the same body again                                                           | recorded, as a repeat         | unchanged          |
| a different body after a valid close-out                                      | refused, `already-closed-out` | unchanged          |
| a `built` build close-out whose head read fails                               | `retry`                       | unchanged          |
| an invalid close-out                                                          | rejected, with every problem  | stays open         |
| a valid close-out whose stored form is over the close-out size limit          | rejected, `too-large`         | stays open         |
| any other close-out of a live attempt                                         | recorded                      | moves to `closing` |

A session can carry several attempts in turn, as a [kept session](./sessions.md#the-kept-session)
does. Its current attempt is the latest one bound to it, whose row records the
[proven caller](../interfaces/api-and-auth.md#the-proven-caller) allowed to close it out, and the
agent reads that attempt's ID with `attempt.current`. The close-out size limit sits below the
[outbox's](../interfaces/facts-and-pepys.md#the-outbox) limit on one fact, so an accepted close-out
always reaches pepys; it also bounds a design's text, which has no limit of its own.

A `built` build close-out that cites a `check` or a `verdict` also gets the head of the item's pull
request. The server checks the body against the close-out schema first, and reads the head from
GitHub only for a body that passes the schema, is `built` and cites checked evidence, outside the
store lock. The read comes before the build rules run, so a body that the build rules then reject,
such as one that cites an unknown criterion, still costs one read. An agent's own `frictionDropped`
count and a friction entry with no target do not fail the schema. `blocked` and `abandoned`
close-outs, a body that cites no checked evidence, and a resend of a recorded close-out never wait
on GitHub. A failed read answers `retry` and settles nothing, and the CLI exits as for an evidence
`retry`. The parser's context holds the head only when the close-out cites checked evidence.

In a `built` build close-out, each cited `check` or `verdict` whose recorded head differs from the
current head gets one `stale-evidence` problem. The problem holds the criterion, the evidence ID,
the head the evidence was recorded at, and the current head. The current head is null when the
close-out has no open pull request to read it from, because the server has no forge (no `github`
section in the config), the item has no linked pull request, GitHub no longer finds the pull
request, or the pull request is closed or merged. Then every cited `check` or `verdict` gets the
problem, with that cause, and the CLI's line names the cause. When the head moved, the CLI's line
tells the agent to cite a `test` or a `live-check` that it ran in place of the stale evidence. The
parser never re-checks the citations of an earlier round's close-out, and no other evidence kind
gets the problem.

For the steps the close-out parser runs and the problems it returns, read
[how a parser reads a close-out](./close-outs.md#how-a-parser-reads-a-close-out). Before settle
files an open item, it matches the item against the open items of the repo the item files in, of the
same kind, by title, trimmed, lowercased and with its whitespace collapsed. A build's open item
names its repo as [close-outs](./close-outs.md#the-build-close-out) describe. When two entries in
one close-out share a repo, a kind and a title, settle files only the first. The kind is the one the
item files with, so a build's open items match the repo's open `core.idea` items.

## Evidence

An agent records evidence with `attempt.evidence`, and cites the evidence ID per criterion in its
build close-out. The input has a `kind`, a `ref` and, for the free-text kinds, `observed`. The
free-text kinds are `test`, `ci-run` and `live-check`: the server stores what the agent says and
checks nothing. `check` and `verdict` are checked kinds. A `check` names a CI check, such as
`pr / checks`, and a `verdict` names a `bun verify` feature, such as `file-item`. The input refuses
`observed` with either, because the server reads the result itself.

For a checked kind the server finds the pull request, reads its state and head from GitHub, and
records the evidence when the result passed at that head. It also records a `check` that hasn't
finished there, or has no run yet, with `observed` set to `pending`, so a builder never waits for
CI. The merge step requires each cited check instead
([the merge](./pipeline.md#owner-sign-off-at-merge)). The pull request is the item's latest linked
one, so after a send-back the server reads the pull request an earlier round opened. The server
builds the [verifier](../interfaces/github.md#the-checked-evidence-reads) beside the forge, and
builds neither when the config has no `github` section.

| Reading at the head                                                           | Answer                             |
| ----------------------------------------------------------------------------- | ---------------------------------- |
| the server has no forge                                                       | `refused`, `no-forge`              |
| the item has no linked pull request                                           | `refused`, `no-pull-request`       |
| the pull request is closed or merged, or GitHub does not find it              | `refused`, `pull-request-closed`   |
| a GitHub call failed                                                          | `retry`, with nothing written      |
| a `check` whose check run is `success`                                        | recorded                           |
| a `check` whose check run is pending                                          | recorded, `pending`                |
| a `check` with no check run of that name, even when a commit status has it    | recorded, `pending`                |
| a `check` whose check run is `failure` or `other`, such as cancelled          | `refused`, `check-failed`          |
| a `verdict` when the gate's check run is pending or absent                    | `refused`, `verify-pending`        |
| a `verdict` when the gate's check run is `other`, such as cancelled           | `refused`, `verify-failed`         |
| a `verdict` when the gate failed or its report does not parse                 | `refused`, `verify-failed`, a note |
| a `verdict` when the gate passed and its report lists the feature as verified | recorded                           |
| a `verdict` when the gate passed and its report lacks the feature             | `refused`, `verdict-missing`       |

A refusal carries the check or the feature and the head the server read, and a `verify-failed`
refusal carries the verifier's note when it has one. Only a check run counts, because an agent acts
with a login that can post a commit status of any name. The verifier reads the feature list from the
pull request's body, so a repo must run its verify gate again when someone edits the body.

The server records a checked row and its fact with the `head` it read. A repeat call with the same
kind, ref and head returns the first fact ID and writes nothing, and a call at a new head writes a
new row. The store keeps a checked row's ref qualified by its head, because its unique key is the
attempt, the kind and the ref, and it gives the ref back bare. A refused call or a `retry` writes no
row and no fact. A call reads GitHub outside the store lock, and checks the session again inside the
lock before it writes. A `check` makes one pull request read and one checks read. A `verdict` makes
the same two reads, and the verifier then reads the checks a second time through its own port, with
the pull request's body. A check run that changes between those reads can therefore differ between
the gate state that decides the refusal and the state the verifier reported.

Merge never reads a checked row's result again. It requires each check that the latest `built`
close-out cites, beside the other required checks, and reads them all at the head it merges, so they
cover a push after the close-out. The server never checks that a check of the cited name exists, so
a cited check that never reports holds the merge until its time limit, as any required check does.

## Stopping a session and giving up

Once an attempt is `closing`, the runner stops its session and the attempt settles when the session
reads as suspended, ended or absent. While the agent is mid-turn, boxxy waits a fixed grace before
the stop, so the agent can tell the owner its close-out went in. Closing the item gets no grace.

`item.close` ends the item's live attempts in the same store change. A sleeping attempt settles at
once as failed with `item-closed`, and boxxy doesn't wake it. Every other live attempt moves to
`closing`, including one whose spawn is still in flight: boxxy sends no second spawn, and stops the
session when it appears. Until then the attempt has no session to read as absent, and it settles as
the next paragraph says.

atc refuses a stop while something else keeps the session's host awake. So that an attempt never
waits in `closing` forever, it settles anyway after a fixed give-up time, as any closing attempt
settles, and gives back its seats and lease. boxxy marks it as a stray, a settled attempt whose
session may still run, lists it in `runner.status`, and keeps sending the stop each tick for a fixed
number of hours before [cleanup](./sessions.md#cleanup) takes over. A closing attempt whose spawn
never produced a session becomes a stray the same way, and the runner keeps looking for its session
by spawn name.

## Skipped attempts

When a [gate](./pipeline.md#step-gates-and-skips) skips a step, `claimNext` writes the skip as one
attempt row, before it decides which item to claim, and returns the skips beside its pick. The row
has the state `succeeded`, the worker `skip`, the engine outcome `skipped` and the skip reason (for
a [wait](./ship-watch.md#the-shipped-wait), `wait-skip:<kind>`), and holds no session, pool, spawn
request or lease. One `boxxy.attempt.skipped` fact goes with it. The skip is the one attempt write
that skips the attempt machine: a separate builder writes it, and the repo test that guards attempt
writes names both builders. One call can skip an item through several steps in a row. The runner's
session reads, stops and forgets pass over the row, because it has no session.

## Settle

Settle ends an attempt in one store change: the state, the failure, the outcome, the end time, the
seat and lease release, every effect's rows and facts, and the `settled` fact. The phase kind
returns the outcome's effects, such as a new item, a relation or closing the item. Settle plans each
effect in order, and skips with a reason a relation named twice, a second close, and a second new
item with the same title. Without those skips, the second insert would break a unique key, the store
would throw and roll back the whole settle, and the attempt would sit in `closing` forever.

When the item is about to hold, settle withholds each effect that changes the item itself: the
close, a relation, and a new kind, field, acceptance list or body. It still files new items, records
each [friction](./close-outs.md#the-build-close-out) proposal, and adds a `blocks` relation from
another item to this one. The `settled` fact lists each withheld effect with its reason, and settle
writes the hold's [notice](./notices.md) in the same change.

Settle never throws on stored data. The phase kind loaded now can differ from the one that accepted
the close-out, so its settle rule runs inside a catch. When it throws, or returns an outcome its
kind doesn't list, the attempt fails with `closeout-unsettleable` and the outcome `unsettleable`,
which no edge matches. The item holds, and `boxxy item retry <item> --phase <phase>` moves it on.

A failure the runner sets wins over any close-out the attempt holds, and such a settle applies no
effects, so it files none of the close-out's open items. An attempt fails with `closeout-missing`
when it settles with no close-out and none of the failures below. A close-out's own settle sets the
failure of a failed outcome, such as a `blocked` build or a review that ended other than passed or
blocked on findings
([the phase kinds](./close-outs.md#what-each-parser-refuses-and-each-settle-asks-for)). The runner
sets every other failure:

| Failure            | Cause                                                                                                                                                     | Counts against `maxAttempts` |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `spawn-refused`    | atc or the worker refused the spawn for a cause other than capacity or an unreachable host                                                                | yes                          |
| `host-unavailable` | the pool's host has refused as unreachable for longer than `recovery.hostUnavailable.giveUpMinutes`                                                       | no, up to five in a row      |
| `spawn-lost`       | no session appeared in time after the claim                                                                                                               | no, up to five in a row      |
| `session-lost`     | the session is absent                                                                                                                                     | no, up to five in a row      |
| `resume-lost`      | the session didn't run within `recovery.resume.giveUpMinutes` of its drop, or of its wake when it never dropped                                           | no, up to five in a row      |
| `timed-out`        | an agent-mode attempt passed `timeoutMinutes`, or a job's read kept failing past it ([job attempts](../../design/boxxy/review-and-merge.md#job-attempts)) | yes                          |
| `stalled`          | an agent-mode session showed no activity for `afterSilentMinutes`                                                                                         | yes                          |
| `skill-missing`    | a skill the recipe lists was missing after the fetch                                                                                                      | yes                          |
| `item-closed`      | the owner closed the item                                                                                                                                 | yes, on a closed item        |
| `usage-limit`      | the reading carried a reset time for the account's usage limit                                                                                            | no                           |

`host-unavailable`, `spawn-lost`, `session-lost` and `resume-lost` are host failures. In each, the
host or atc lost the attempt, so a host failure uses up none of the item's attempts. Five host
failures in a row at one phase hold the item with `host failures used up`
([where an item stands](./pipeline.md#how-boxxy-decides-where-an-item-stands) covers the count).

When an attempt fails as `spawn-refused` or `host-unavailable`, boxxy stores the refusal's error
code, the cause under that code and the message in the attempt's `refusal` column. `item_get` and
`attempt_get` show who refused the spawn and why. A refusal from atc keeps atc's code. The worker's
own checks before a spawn or a wake refuse with a code of their own and no cause:
`agent_not_scoped`, `folder_not_trusted` or `git_credential_not_configured`. A resume of a session
that atc no longer has is refused with `no_such_session`.

Each `ended` reading of a live attempt stores atc's short text for the exit, such as `killed` or
`imp is <state>`, in the attempt's `exitDetail` column, and the latest reading wins. The settle
never clears it, so an attempt that fails later as `resume-lost` or `closeout-missing` keeps atc's
last word on why the session ended. `item_get`, `attempt_get` and the `settled` fact show it, and it
is null when atc gave no text or no `ended` reading came.

### A spawn refused for capacity

A spawn that atc refuses for capacity, or because the host is unreachable and has not yet refused
for its give-up time ([below](#a-spawn-refused-by-an-unreachable-host)), keeps no attempt. The claim
writes the attempt before the spawn, because atc uses the attempt ID as its idempotency key, and the
refusal then deletes it. In one store change, dispatch inserts a row in the `capacity_refusals`
table ([the store](./store.md#capacity-refusals)), releases the lease, deletes the attempt with the
seats, bound sessions and decisions that belong only to it, and writes the `settled` fact. The
attempt builder writes the deletion, as it writes every change to an attempt except a skip.

The released lease stays, so the item's next lease takes a new generation and a write under the
refused attempt's lease is stale. A second refusal of the same claim finds no attempt and is refused
with no write. The fact carries the failure `no-capacity`, the outcome `lost` and atc's refusal, as
it did when the attempt stayed, so pepys sees no change. The refusal row holds what atc answered:
its error code, the cause it names under that code (`ram_budget_exceeded`, for example), and its
message, cut to 500 characters. All three are null when atc gave no answer. The attempt row is gone,
so `item_get` shows no capacity refusal. The refusal uses up no attempt, and the item stays ready.
The pool then gives no pick for `recovery.capacity.holdSeconds`, which defaults to 60.

The claim numbers an attempt one above the highest number among the item's attempts in that phase. A
deleted attempt leaves no gap behind the latest one, so the next claim takes the number that the
refused attempt had. Nothing reads an attempt number as unique over time: pepys keys an attempt by
its ID, and only the store's unique key on the item, phase and number needs the number free.

`runner.status` shows `capacityRefusals`: the time and refusal of the latest row, and
`sinceLastSpawn`, the count of rows at or after the start of the latest attempt that started a
session. A burst of refusals therefore reads as one growing count with its cause beside it.

### A spawn refused by an unreachable host

atc answers `host_unavailable` for a host it cannot ready. With the problem `ram_budget_exceeded`
that is a refusal for capacity. For any other problem, such as `econnrefused` while the host
restarts, the worker reports the cause `host-unavailable`, and the claim treats it as a pause. It
records the refusal row, releases the lease and deletes the attempt as a refusal for capacity does,
so the refusal uses up no attempt and the item stays ready.

The runner holds the pool back for `recovery.hostUnavailable.firstWaitSeconds` after the first
refusal in a row, and doubles the wait after each later one, up to `maxWaitSeconds`. The pool's
count starts again when a spawn starts a session, when a later reading confirms a spawn, or when atc
refuses for any other cause, which shows that the host answered. A reconcile respawn goes into no
pool that a refusal held back earlier in the tick. The count and its start time live in the runner's
memory, so a restart starts over. When a pool's host has refused for longer than
`recovery.hostUnavailable.giveUpMinutes` in a row, the next refusal fails the attempt as
`host-unavailable`, with atc's refusal on its row, and the failure uses up none of the item's
attempts. The loader refuses a block that sets a first wait above the longest wait. The key names
and defaults are in the example rules file.
