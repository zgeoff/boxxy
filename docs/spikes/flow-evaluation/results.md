# Results: evaluating a flow by replay

## Setup

- Bun 1.4.3 and Node 24.23.0, on a 16-core x86-64 Linux host under WSL2, with bubblewrap 0.12.0 and
  util-linux `unshare`. Unprivileged user namespaces work on this kernel.
- The host ran other work during the runs, so each timing gives two runs where they differ. Read the
  p50; the p99 and the max move with the load.
- The spike depends on nothing new. It is plain TypeScript on Bun, with `bun:test`, `bun:jsc`,
  `node:vm` and the `node:` modules.
- The repo's lint, knip, format codemod and `rig unit` skip `docs/spikes/**`, as they skip the
  design sketches. The spike type-checks with its own `tsconfig.json`: run
  `tsrs --noEmit -p docs/spikes/flow-evaluation/tsconfig.json` from the repo root.

| Path                 | What it holds                                                                         |
| -------------------- | ------------------------------------------------------------------------------------- |
| `engine/evaluate.ts` | `evaluate`, the handles, `first`, `hold` and `end`                                    |
| `engine/drains.ts`   | the three drains the spike compares                                                   |
| `engine/explore.ts`  | the explorer                                                                          |
| `flows/`             | the go-ahead flow, the rollout parent, the hard cases, and the bundle that names them |
| `evaluator/`         | the child process, its guard, and the client that kills and restarts it               |
| `bench/cost.ts`      | question 4                                                                            |
| `isolation/`         | question 5: the probe and the script that runs it under each wrapper                  |

## Flows as plain code

`flows/go-ahead.ts` is the land flow from the reports and messages design: build, list the changed
paths, report and await a `goAhead` message that names the head, then merge. `flows/rollout.ts`
files one child item per repo, awaits them all with `Promise.all`, and sends one report. Both read
top to bottom with no sign of replay. `flows/go-ahead.test.ts` and `flows/rollout.test.ts` drive
each one through its history, step by step.

The spike's flows cast step values, because the spike has no zod schemas. A typed handle is the
kit's job, and the spike didn't test it.

## Waiting detection

The engine runs the flow, drains, and then reads whether the flow's promise settled.
`engine/waiting.test.ts` runs each case on a history where `b` landed before `a`, under three drains
and two forms of handle: a `Promise` subclass that marks each awaited handle, and a plain promise.
`evaluator/evaluator.test.ts` runs the cases that need a separate process. The table gives the
subclass's verdicts; plain handles give the same, except where a row says otherwise.

| Case                                         | Full drain                                                           | 3-tick drain                                     | Why                                                         |
| -------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------- |
| `Promise.all` over two handles               | `end`                                                                | `awaits-foreign` fault; `end` with plain handles | each `await` of a subclassed handle costs extra ticks       |
| `first([a, b])`                              | `end b=built`                                                        | fault; `end` with plain handles                  | `first` picks by history order                              |
| `Promise.race` over the same handles         | `end a=built`                                                        | fault                                            | a native race picks by array position, so `first` is needed |
| awaited child item, open                     | `waiting`                                                            | `waiting`                                        | the filing is a pending handle                              |
| 50 nested async helpers                      | `end`                                                                | fault                                            | the full drain follows any depth                            |
| `await new Promise(() => {})`                | `awaits-foreign` fault                                               | the same                                         | no engine promise is pending                                |
| a bare promise beside an ignored start       | `awaits-foreign` with exact detection; `waiting` with plain promises |                                                  | see the next section                                        |
| `setTimeout`, no guard                       | `awaits-foreign` fault                                               | the same                                         | the timer can't fire inside a synchronous drain             |
| `setTimeout` or `Date.now()` under the guard | `threw` fault                                                        |                                                  | the guard refuses the call                                  |
| `Date.now()`, no guard                       | picks a branch silently                                              |                                                  | only the guard catches it                                   |
| `try`/`catch` round a reused key             | `key-reused` fault                                                   |                                                  | a handle never rejects, so the catch never runs             |
| a flow that throws                           | `threw` fault                                                        | fault; `threw` with plain handles                |                                                             |
| `for (;;) {}`                                | killed at 100 ms                                                     |                                                  | the parent's timer                                          |
| `for (;;) await Promise.resolve()`           | killed at 100 ms                                                     |                                                  | the microtask queue never empties                           |
| module state in a warm child                 | a different answer to the same request                               |                                                  | nothing in the evaluator resets the module                  |
| a flow that acts after its evaluation closed | ignored                                                              |                                                  | each handle checks that its evaluation is open              |

A drain of a fixed count of ticks fails a native race and the nested helpers with either form of
handle, so the count is no fix. Both full drains pass every case: Bun's synchronous
`drainMicrotasks` from `bun:jsc`, and one macrotask turn through `setImmediate`, which runs on Node
too. Under the macrotask drain, a flow's own `setTimeout(0)` can fire inside the turn, so the guard
matters more there. The engine lib must not import `bun:jsc`, so the evaluator passes the drain in.

### Exact detection of a foreign await

Native `await` on a plain promise never calls its `then`; the spike checked this in Bun 1.4.3. So
the engine can't see which handles a flow awaited. A `Promise` subclass with its own `then` makes
`await` go through `then`, and the engine marks each awaited handle. That gives exact detection, but
the repo's `unicorn/no-thenable` lint refuses a `then` on a class, and the repo adds no exceptions.

With plain promises (`awaitCheck: 'any-pending'`), the engine faults a pending flow only when it
made no pending handle at all. A flow that ignores one handle and awaits a bare promise then reads
as waiting. Once that handle settles, it holds with `nothing to wait for`. It never hangs.

## The key check

`engine/replay.test.ts` changes the flow under a history that holds `build/1` as a done `build`
step.

| Change                                                | Result                                                                                                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `build/1` now starts the `review` step                | `key-reused`, held `step build`, asked `step review`; the item holds                                                      |
| `build/1` now sends a report                          | `key-reused`, held `step build`, asked `report landed`                                                                    |
| two steps under one key in one evaluation             | `key-reused`                                                                                                              |
| `build/1` asked with another input, the design's rule | the kept result stands, and the flow moves on to `diff/h1`                                                                |
| the same, under a strict input check                  | `input-changed`, and the item holds until a person retries the key, since `build/1` reads an item field a person can edit |
| a failed `build/1` asked with another input           | the next attempt takes the new input                                                                                      |

## Cost

`bench/cost.ts` runs a flow that awaits `work/1` … `work/N` in turn, over a history of N done
entries, so each evaluation replays N awaits and waits on the next. The tables give the plain
handles first, and the subclassed handles from earlier runs second.

| Measure                           | 1 entry          | 20 entries         | 200 entries        |
| --------------------------------- | ---------------- | ------------------ | ------------------ |
| in process, p50                   | 1 µs; 3 µs       | 8 µs; 20–26 µs     | 83 µs; 217–282 µs  |
| warm child round trip, p50        | 128 µs; 35–57 µs | 144 µs; 106–186 µs | 295 µs; 436–478 µs |
| warm child round trip, p99        | 0.4 ms; 0.6 ms   | 0.4 ms; 1.2–2.0 ms | 1.9 ms; 2.2–6.1 ms |
| `node:vm` context in process, p50 | 3 µs; 4 µs       | 17 µs; 18–25 µs    | 159 µs; 220–223 µs |

| Measure                                                               | Result                                                    |
| --------------------------------------------------------------------- | --------------------------------------------------------- |
| refresh of 20,000 items of 20 entries, in turn through one warm child | 3.15 s; 3.3–3.6 s with subclassed handles; p99 under 1 ms |
| spawn and load of the child until it answers, prebuilt `.js`          | p50 3.5–7 ms                                              |
| the same from `.ts` source                                            | p50 5–14 ms                                               |
| a busy flow killed at 100 ms, then the next answer from a new child   | 106 ms                                                    |
| create a `node:vm` context and load the bundle into it                | p50 0.18–0.22 ms                                          |
| the slowest single round trip seen, 200 entries                       | 39 ms                                                     |

The design assumes under 1 ms per evaluation, the pipe included, and a refresh of 20,000 items in
under 20 seconds. Both hold, with room to spare. Replay costs about 0.4 µs per history entry in
process with plain handles, and about 1 µs with subclassed ones. The pipe and JSON add about 100 µs.
A history would need tens of thousands of entries to reach the 100 ms limit, but a pause for garbage
collection on a busy host reached 39 ms once.

A fresh `node:vm` context per evaluation would cost about 0.2 ms, and add about 4 s to a refresh of
20,000 items. In Bun, a fresh context starts with a counter at module level reset, and with no
`setTimeout`, `fetch`, `queueMicrotask`, `process` or `Bun`. It has its own `Date` and `Math`, which
a guard on the child's global doesn't reach, so the guard must run inside each context. The spike
checked these by hand, and didn't run the flows through a fresh context per evaluation. A context
doesn't replace the child process: a time limit in the same process can't stop a flow that loops on
microtasks.

## Isolation

`isolation/run.ts` runs `isolation/probe.ts` under each way of starting the evaluator. The probe
prints only allowed or denied.

| Probe                         | bun     | bun, empty env | `unshare -rn` bun | `bwrap` bun                 | `node --permission` | `unshare -rn` + `node --permission` |
| ----------------------------- | ------- | -------------- | ----------------- | --------------------------- | ------------------- | ----------------------------------- |
| read `/etc/passwd`            | allowed | allowed        | allowed           | denied                      | denied              | denied                              |
| read a file beside the bundle | allowed | allowed        | allowed           | denied                      | denied              | denied                              |
| list `/`                      | allowed | allowed        | allowed           | denied                      | denied              | denied                              |
| write `/tmp`                  | allowed | allowed        | allowed           | allowed, to a private tmpfs | denied              | denied                              |
| spawn `/bin/sh`               | allowed | allowed        | allowed           | denied, no binary there     | denied              | denied                              |
| environment variables         | all     | 0              | 0                 | 1                           | 0                   | 0                                   |
| `import('node:' + 'fs')`      | allowed | allowed        | allowed           | allowed                     | allowed             | allowed                             |
| connect to `1.1.1.1:443`      | allowed | allowed        | denied            | denied                      | allowed             | denied                              |

- An empty `env` on the spawn clears the environment and nothing else.
- `unshare -rn` gives the child an empty network namespace, with no route out. It costs about 1 ms
  more per spawn, and it leaves the filesystem open.
- `bwrap --unshare-all --clearenv` binds only the system libraries, the Bun binary and the bundle's
  folder. It denies the network and every host file outside those binds. It denies spawning only
  because the sandbox holds no other binary: the Bun binary itself could still be spawned. It added
  3.5–23 ms per spawn on this host, and the warm round trip is unchanged. The evaluator ran under it
  and answered.
- Node 24's `--permission` denies files and processes, and has no network permission. Its docs say
  that it "does not protect against malicious code". Paired with `unshare -rn`, it denies everything
  the probe tries, but it would move the evaluator from Bun to Node.
- An import of `node:fs` by a built name gets past a bundler's list of allowed imports. Only the
  process boundary stops what it can then do.

## Explorer

`engine/explore.ts` evaluates, then feeds each result that each pending thing could get, and
evaluates again from the top: each outcome of a wanted step and `failed` until the key is used up,
`ended` for a filed item, and each listed value of an awaited message. `bun explore-go-ahead.ts`
prints the go-ahead flow's paths.

- With answers that name the built head, the explorer finds 49 paths in 75 evaluations, in 5 ms. The
  verdicts are `end merged`, `end stopped`, `hold blocked`, `hold conflicted` and
  `hold attempts used up`. A path such as
  `build/1=built → diff/h1=listed → goAhead={"head":"h1","choice":"stop"}` ends `stopped`.
- With an answer that names an older head as well, the `while` loop that skips stale answers never
  runs out of branches. The explorer stopped at its budget of 10,000 evaluations, with 6,665 paths,
  in 1.9 s.
- Paths that differ only in which example a step returned print the same, such as `diff/h1=listed`
  for a steering path and for a plain one. A label per example fixes that.

## Untested

- A fresh `node:vm` context per evaluation inside the child, end to end.
- The guard is a list of five globals. `crypto`, `process.hrtime` and `Bun.nanoseconds` still reach
  randomness and the clock.
- A child that dies mid-request: the client reports it as `timed-out` after the full 100 ms. A
  rejected promise that nobody awaits, beside a pending handle, is untested in the child.

- Typed handles: the spike has no zod schemas, and its flows cast step values.
- A Bun `Worker` as an in-process evaluator, and whether its `terminate()` stops a flow that loops
  on microtasks.
- Deno's permissions: Deno isn't installed on the host.
- The server host: the isolation results hold for this WSL2 kernel. The server's own kernel may
  refuse unprivileged user namespaces.
- A seccomp filter under `bwrap` to deny `execve` outright.
- Exact foreign-await detection through Node's `async_hooks` promise hooks, which would need no
  `then` override. Bun's support for them is untested.
- Retries, `close`, `get()` and `state()` beyond what the flows above call, and the explorer's
  pruning of paths that reach the same history.
