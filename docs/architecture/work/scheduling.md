# Scheduling

boxxy places wanted runs when it refreshes an item and reserves capacity when it claims a run. The
live deployment supplies the scheduling policy, even for a run whose item is pinned to a draft. The
scheduler uses stored placement and order to pick a run, which keeps deployment code outside the
claim transaction. The scheduler checks pool backoff and available seats at claim time so competing
claims share capacity.

```mermaid
flowchart LR
    Replay[Flow replay] -->|Wanted starts| Placement[Live placement and ordering]
    Placement -->|Pool and sort key| Wanted[Stored wanted runs]
    Wanted --> Claim[Claim transaction]
    Backoff[Pool backoff] --> Claim
    Limits[Live limits and held seats] --> Claim
    Claim -->|Attempt and reserved seats| Dispatch[Attempt dispatch]
```

A wanted run comes from a start that replay marks as `wanted`. The assigned pool computes a sort
key, an ordered list of values that ranks the run within that pool. Backoff is a pause on new claims
from a pool. A seat is one unit of capacity held by an attempt in a named limit.

See [Flow replay](./flow-replay.md) for how replay produces starts and refresh guards its writes.
See [Attempts](./attempts.md) for what happens after the claim commits.

## Placement

The flow and recipes come from the item's version. The live evaluator picks the first pool whose
`takes` matches the run. For a matched run, refresh stores the pool name and its `order` result. The
scheduler matches pools and limits against the same text fields, so a start field can change both
the run's pool and which limits count it. Start fields can override scalar item fields, and the
run's own identity fields take precedence over both. Pools, limits and the pool's `order` see the
item's fields as the item type's schema in the item's version parses them, as plain data, so a
field's default counts as its value. If `order` uses those fields, the owner can edit the item to
change its priority.

The deployment check can reject a runnable step with `no-pool`. The check looks for pools that could
take the step. Refresh checks item-field and version conditions. If ordering succeeds, the scheduler
skips runs that matched no pool. They stay wanted without placement. When refresh records an
ordering failure, including an invalid sort key, it holds the item with a flow fault. An ordering
timeout is retried first, as [Flow replay](./flow-replay.md#verdicts-and-intents) says. Refresh
stores no wanted runs from the failed evaluation, so the scheduler cannot claim any of them.

Refresh marks an open item on live as stale when its last evaluation used a different version. Fresh
pinned items keep their placement when the live version changes. At claim time, the scheduler uses
the stored sort key and looks up the pool by name. If you change which runs a pool matches, a fresh
pinned run can stay in that pool. If you remove the pool, the run can stay waiting. With no live
version loaded, the scheduler skips refresh and claims.

## Claim order

The scheduler checks pools in the order the live deployment declares them and skips stale wanted
runs. Within a pool, it compares sort keys in ascending order, then breaks ties by oldest wanted
time, item key and run key. Preserve the wanted time while a key stays wanted across refreshes, and
carry it through an attempt so the next claim can still use its original age to break a tie. An
explicit retry resets that age. When a full limit blocks a run, the scheduler can still claim later
runs that fit.

Run `boxxy why <item> --human` to see which steps are running, which are queued and which have used
up their attempts. You can see full limits beside each queued step, and each message the item awaits
with the value of the item's report. When a step's attempts came back returned since its latest
retry, the reason of its newest return shows beside it with the worker's own words, such as
`last returned not-now: usage limit: resets 5pm`, so a queue that keeps failing to start reads
differently from a healthy one. While a run's pool is in backoff, `pool paused until` and the
deadline show beside it, even when the backoff came from another item's run.

For an item held with `flow fault`, it shows each fault of the stored evaluation as its kind and
message, such as `timed-out` and `the route passed the 100 ms limit`, one line per fault. The human
output prints each control character in a return's detail, a message or a report, such as a newline,
as its `\u` escape, so each fault and each awaited message stays on its line.

Omit `--human` for the full `item.why` response in JSON, whose `faults` holds the same kinds and
messages. In that response each run's `returned` holds its newest return reason, `not-now` or
`lost`. It is null when the run has no return since its latest retry, or when the store recorded no
reason for its newest return. `returnedDetail` holds the worker's words for that return, and is null
when the worker gave none. `pausedUntil` holds the backoff deadline of a waiting run's pool, and is
null once the backoff is over. A settlement can end the backoff before that deadline.

For a wanted run with a pool, `ahead` counts fresh runs that rank ahead of it in the same pool and
fit under current limits. Read `ahead` as a count within that pool because it ignores backoff, which
`pausedUntil` shows, and earlier pools.

## Pool backoff

The store records the backoff deadline and the count of qualifying returns under the attempt's pool
name. A `not-now` return sets the deadline in the same transaction that frees the attempt's seats.
With each successive qualifying return, the pause doubles up to a maximum. Until the deadline, the
scheduler skips that pool and can claim from later pools. Once the deadline passes, the scheduler
can claim from the pool again and the count stays the same. A non-cancelled settlement clears the
count and deadline, even on failure. Cancellation and a return for a lost worker leave the backoff
as it was.

## Seats

The scheduler matches the run's stored fields against the live `counts` filters. It reserves one
seat in each matching limit when it claims a run, so runs in different pools share capacity when the
same limit counts them. The store counts seats by limit name from the reservations made at claim
time. The scheduler applies policy changes to new claims. Existing attempts keep their reservations
until they settle or return, so a lower maximum can block new claims without ending an attempt.

Keep selection and reservation in the same SQLite write transaction. The store locks out other
writers before reading capacity, so they cannot claim the same free seat. In the same transaction,
the store records the starting attempt, its seats and the `attempt.claimed` fact and removes the
wanted run. The store marks the item stale so another claim for that item waits for replay to
account for the new attempt. When no plug-in hosts the run's worker, the store holds the run's item
in place of the claim. The hold stays after a plug-in hosts the worker again, until a new live
version or a change to the item makes refresh evaluate the item. On rollback, the run stays
available and no partial reservation remains. Dispatch contacts the worker after commit, so attempts
hold seats while starting, running or closing.
