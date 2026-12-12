# Scheduling

boxxy places wanted runs when it refreshes an item and reserves capacity when it claims a run. The
live deployment supplies the scheduling policy, even for a run whose item is pinned to a draft.
The scheduler uses stored placement and order to pick a run, but checks pool backoff and available
seats at claim time. This keeps deployment code outside the claim transaction and lets competing
claims share the same capacity.

```mermaid
flowchart LR
    Replay[Flow replay] -->|Wanted starts| Placement[Live placement and ordering]
    Placement -->|Pool and sort key| Wanted[Stored wanted runs]
    Wanted --> Claim[Claim transaction]
    Backoff[Pool backoff] --> Claim
    Limits[Live limits and held seats] --> Claim
    Claim -->|Attempt and reserved seats| Dispatch[Attempt dispatch]
```

A wanted run comes from a start that replay marks as `wanted`. The assigned pool supplies a sort
key, an ordered list of values that ranks the run within that pool. Backoff is a pause on new claims
from a pool. A seat is one unit of capacity held by an attempt in a named limit.

Read how replay produces starts and refresh guards its writes in [Flow replay](./flow-replay.md).
Read what happens after the claim commits in [Attempts](./attempts.md).

## Placement

The item's version supplies the flow and recipes. The live evaluator picks the first pool whose
`takes` matches the run. For a matched run, refresh stores the pool name and its `order` result.
Pool and limit matches use the same text fields, so a start field can change both where a run goes
and which limits count it. Start fields can override scalar item fields, and the run's own
identity fields take precedence over both. The pool's order receives the stored item fields, so
the owner can change priority by editing the item when the order reads those fields.

The deployment check can refuse a runnable step with `no-pool`. It checks potential coverage and
leaves item-field and version conditions to refresh. After successful ordering, an unmatched run
stays wanted without placement and the scheduler passes it over. When refresh records an ordering
failure, including an invalid sort key, it holds the item with a flow fault and stores no wanted runs.
Preserve the distinction so the scheduler cannot claim part of a failed evaluation.

Refresh marks an open item on live as stale when its last evaluation used a different version.
Fresh pinned items keep their placement when the live version changes. A claim uses the stored
sort key and looks up the pool by name, so changing a match can leave a fresh pinned run in its old
pool, and removing the pool can leave the run waiting. With no live version loaded, the scheduler
skips refresh and claims.

## Claim order

The scheduler walks pools in live declaration order and skips stale wanted runs. Within a pool it
compares sort keys in ascending order, then breaks ties by oldest wanted time, item key and run key.
Preserve the wanted time while a key stays wanted across refreshes, and carry it through an attempt
so the next claim can still use its original age to break a tie. An explicit retry resets that
age. A run blocked by a full limit leaves later runs eligible, so one saturated limit need not
hold up the pool.

The owner can inspect a stored run with `item.why`. For a placed wanted run, `ahead` counts fresh,
earlier runs in the same pool that fit under current limits. Read it as a count within that pool,
because it does not account for backoff or earlier pools.

## Pool backoff

The store records the backoff deadline and the count of qualifying returns under the attempt's
pool name. A return for worker capacity, an unavailable host or a usage limit sets the deadline in
the same transaction that frees the attempt's seats. The pause doubles up to a ceiling on
successive qualifying returns. The scheduler skips that pool until its deadline and can claim
from later pools meanwhile. Expiry allows claims again without resetting the count. A
non-cancelled settlement clears the count and deadline, even on failure. Cancellation and a return
for a lost worker leave the backoff as it was.

## Seats

The scheduler matches the run's stored fields against the live `counts` filters. A claim takes one
seat in each matching limit, so runs in different pools draw from the same capacity when the same
limit counts them. The store counts seats by limit name from the reservations made at claim time.
Changes to policy govern new claims. Existing attempts keep their reservations until they settle
or return, so a lower maximum can block new claims without evicting an attempt.

Keep selection and reservation in the same SQLite write transaction. The store locks out other
writers before reading capacity, so they cannot claim the same free seat. The transaction records
the starting attempt, its seats and the `attempt.claimed` fact together and removes the wanted
run. It marks the item stale so another claim for that item waits for replay to account for the
new attempt. A rollback keeps the run available and leaves no partial reservation. Dispatch
contacts the worker after commit, so seats cover attempts that are still starting or closing as
well as those already running.
