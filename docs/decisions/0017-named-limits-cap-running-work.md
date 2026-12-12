# 0017: Named limits cap running work

- Date: 2026-11-11
- Updated: 2026-12-09
- Decided by: the owner
- Status: decided

## Decision

Use named limits to cap running work across a deployment. Set a maximum for each limit and use a
filter to choose which runs count toward that limit. When boxxy claims a run, it takes one seat in
every matching limit at once. If any matching limit is full, boxxy takes no seats and leaves the run
waiting.

Use pools only to select and order runs. Any run that matches a limit can use a free seat in that
limit. Boxxy releases an attempt's seats when the attempt settles. If other work needs those seats,
boxxy lets the running attempt finish.

See [how boxxy reserves seats](../architecture/work/scheduling.md#seats).

## Why

- The deployment had a fixed number of worker machines in November 2026. Boxxy can use spare
  capacity for any work when every matching limit has room.
- The owner can cap work per repository or per worker across pools and see which limit blocked a
  claim.

## Rejected alternatives

| Option | Why not |
| --- | --- |
| Reserve a pool slot for work that needs a person. | Boxxy leaves the slot empty when no such work is ready. |
| Check capacity with a gate before claiming work. | Boxxy can exceed the cap if two claims pass the gate at the same time and proceed without checking again. |
| Use a shared pool to cap total running work and take a slot in both pools on each claim. | Boxxy bypasses the cap whenever it claims work from a pool that leaves out the shared pool. The owner needs a separate rule to cap work per repository across pools. |
| Count all held slots across pools. | The owner can set only one shared cap and cannot tell whether a claim hit the pool cap or the shared cap. |
