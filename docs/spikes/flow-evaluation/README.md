# Spike: evaluating a flow by replay

This spike tests the biggest bet in the rebuild design: a flow is a plain async function, and the
engine re-runs it from the top against the item's history at every evaluation, in a child process.
It measures whether the engine can tell a waiting flow from a working one, what an evaluation costs,
and what keeps the child away from the network and the filesystem.

## Question

Can the engine own every promise a handle returns, run a plain `await` flow until it drains, and
call it waiting only when it is blocked on those promises? Does the key check catch a flow that
changed under its history? Does the evaluation fit 100 ms, and a refresh of 20,000 items, through a
warm child process? What on Linux denies that child the network and the filesystem?

## Answer

| Question                                           | Verdict                 | Key number                                                                          |
| -------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------- |
| A go-ahead flow and a rollout parent as plain code | holds                   | both read top to bottom, with no replay in sight                                    |
| Telling waiting from working                       | holds with a change     | a full microtask drain passes every case; a drain of 3 ticks fails a 50-deep helper |
| The key check on a changed flow                    | holds                   | a key moved to another step or a report is `key-reused`                             |
| Cost                                               | holds                   | 20,000 items of 20 entries refresh in 3.2 s through one warm child                  |
| Isolation                                          | open question, informed | only `bwrap` denies both the network and the host files from Bun                    |
| Explorer                                           | holds with a change     | 49 paths in 75 evaluations; one stale answer makes the paths endless                |

Keep the plain async flow. The design should make these changes:

1. Specify the drain as a full drain of the microtask queue, and let the evaluator pass it in. One
   macrotask turn or Bun's `drainMicrotasks` both work. A fixed count of ticks fails.
2. Add a fault for a flow that awaits a promise the engine doesn't own, and keep handles plain
   promises. The engine then catches a flow that made no pending handle at all. A bare promise
   beside an ignored handle waits, then holds with `nothing to wait for`. Exact detection needs a
   `then` override, and the repo's `unicorn/no-thenable` lint refuses it, on a subclass too.
3. Have the evaluator remove `Date`, the timers, `Math.random`, `fetch` and `performance.now` before
   it loads a bundle, so these faults show as `threw` and not as a silent wrong branch.
4. Stop module state from carrying between evaluations in a warm child. A module-level counter
   changed the answer to the same request. One untested option is a fresh `node:vm` context per
   evaluation, which costs 0.2 ms. It resets the counter, but has its own `Date` and `Math`, so the
   guard must run inside it.
5. Cap how often the explorer feeds one message per path, and say so in the exploration. A `while`
   loop that skips stale answers makes the path space endless.
6. Keep the kept-result rule for a changed input. A strict input check holds every item a person
   edits until someone retries the key.

## Run it

```bash
cd docs/spikes/flow-evaluation
bun test .                        # questions 1, 2, 3 and 6
bun explore-go-ahead.ts           # the go-ahead flow's paths; add --stale-answers for the endless case
bun bench/cost.ts                 # question 4
bun isolation/run.ts              # question 5
```

[Setup](./results.md#setup) gives the versions and the host.

## Results

[results.md](./results.md) holds every case, table and number, with the reason behind each.

## Untested

Typed handles, a Bun `Worker`, Deno, and the server host's own kernel are untested.
[Untested](./results.md#untested) lists each gap.
