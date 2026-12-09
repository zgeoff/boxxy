# Dispatch

- **Decision records:** [0001](../../decisions/0001-claims-live-in-the-boxxy-store.md),
  [0005](../../decisions/0005-the-core-stays-generic.md)

Dispatch gives each wanted run a seat and a worker, follows the attempt until it settles, and writes
the result into the item's history. It knows a run by its step name, its recipe and a bag of text
fields. It knows nothing about what the step does.

## Shape

```mermaid
flowchart LR
  wanted[(wanted runs)] --> claim[the claim]
  policy[limits, pools] --> claim
  claim -->|"attempt, seats, facts"| store[(store)]
  claim -->|"start"| worker
  worker -->|"readings"| machine[attempt machine]
  machine -->|"settled"| store
  store -->|"change count"| engine
  person -->|"retry, cancel"| store
```

## Contracts

### The claim

```ts
const claimed = await claimNext({ store, policy, now });
// → { kind: 'claimed', attemptId: 'at_7k2', item: 'bx-412', key: 'build/2', pool: 'build' }
//   or { kind: 'none', waiting: 14, blocked: [{ limit: 'agent-sessions', waiting: 9 }] }
```

```ts
// dispatch module. `policy` is the live version's limits and pools.
type Claimed =
  | { readonly kind: 'claimed'; readonly attemptId: string; readonly item: string; readonly key: string; readonly pool: string }
  | {
      readonly kind: 'none';
      readonly waiting: number; // wanted runs that took no seat
      readonly blocked: readonly { readonly limit: string; readonly waiting: number }[];
    };
```

### The field bag

Each wanted run carries one bag, built when the server stores the run. [A limit and a
pool](./kit.md#limits-and-pools) match on it, by the names of the kit objects they reference. A
later row wins over an earlier one of the same name.

```text
…          each of the item's fields that is text, a number or a boolean, as text
…          each field of the run's `start`
type       the item's type
step       the step's name
recipe     the recipe's name
worker     the recipe's worker
version    `live` or `draft`
```

### The worker port

```ts
const started = await worker.start({
  attemptId: 'at_7k2',
  step: 'build',
  settings: {
    agent: 'boxxy',
    model: 'claude-opus-5-5',
    effort: 'medium',
    prompt: 'prompts/build-bug-v1.md',
    tools: ['Read', 'Edit', 'Bash(bun test:*)'],
  },
  files: { 'prompts/build-bug-v1.md': 'Fix the bug in {{ item.title }}. …' },
  input: { plan: null, findings: [] },
  context: { item: 'bx-412', title: 'Fix the parser', fields: { repo: 'acme/widgets' } },
  continues: null,
  tryTarget: null,
  rerun: null,
});
// → { kind: 'started', session: 'ses_91',
//     recorded: { repo: 'acme/widgets', startCommit: '9f2c…', sessionId: 'ses_91' } }
//   or { kind: 'refused', cause: 'capacity', reason: 'no free slot on the target' }
```

```ts
// model lib. Adapters: one per worker a plug-in declares, such as an agent session host, and the
// server's `fn` worker, which runs every function, and `proc`, which runs every process; a
// scripted worker in the repo's tests.
// Every call is safe to send twice. After a call that failed with no answer, dispatch reads the
// attempt before it calls again.
interface WorkerPort {
  start(request: StartRequest): Promise<StartOutcome>;
  read(attempt: HostedAttempt): Promise<Reading>;
  stop(attempt: HostedAttempt): Promise<'stopped' | 'absent'>; // keeps what the attempt wrote
  forget(attempt: HostedAttempt): Promise<'forgotten' | 'absent'>; // frees what the worker kept
}

interface StartRequest {
  readonly attemptId: string; // the idempotency key: a second start with it starts nothing
  readonly step: string;
  readonly function: string | null; // the function or process the recipe names, for `fn` and `proc`
  readonly settings: unknown; // the recipe's settings, parsed by the worker's schema
  // each file the settings' `deploymentFile()` fields name, from the claimed version: path to text
  readonly files: Readonly<Record<string, string>>;
  readonly input: unknown; // parsed by the step's input schema
  // For a worker that asks its agent for structured output: a JSON Schema draft-07 object whose
  // one required property, `result`, is the union of the step's outcomes, each `{ outcome, value }`.
  // Dispatch builds it once with zod's `draft-7` target; an agent host refuses a top-level union.
  // The worker passes it unchanged, and reports the `result` it gets back as its `done` reading.
  // Dispatch parses that with the step's own schema, whatever the worker asked for.
  readonly outcomes: unknown;
  readonly context: RunContext;
  // the attempt whose session this one picks up, when the run's `continues` names a run
  readonly continues: HostedAttempt | null;
  // For an item on a draft, the server configuration's try target for this worker. The worker
  // writes there and nowhere else. null for every other item.
  readonly tryTarget: unknown;
  // for a try that runs a past run again: what that run's worker recorded at its start
  readonly rerun: Readonly<Record<string, string>> | null;
}

// what the core knows of the item, for a worker that needs it, such as to name a session
interface RunContext {
  readonly item: string;
  readonly title: string;
  readonly fields: Readonly<Record<string, string>>;
}

interface HostedAttempt {
  readonly attemptId: string;
  readonly session: string | null; // the worker's own name for what runs the attempt
}

type StartOutcome =
  // `recorded`: what a later run needs to start from the same place, such as a commit
  | { readonly kind: 'started'; readonly session: string | null; readonly recorded: Readonly<Record<string, string>> }
  | { readonly kind: 'refused'; readonly cause: 'capacity' | 'host-unavailable' | 'other'; readonly reason: string }
  | { readonly kind: 'unknown'; readonly reason: string }; // the call failed with no answer

// `Usage` is the record's: totals for this attempt alone, or `unavailable`
type Reading =
  | { readonly kind: 'going'; readonly lastActivityAt: number; readonly usage: Usage }
  | { readonly kind: 'done'; readonly outcome: string; readonly value: unknown; readonly usage: Usage; readonly touched?: Touched }
  | { readonly kind: 'failed'; readonly reason: string; readonly usage: Usage; readonly touched?: Touched }
  // the host stopped the attempt at its account's usage limit; not the work's fault
  | { readonly kind: 'usage-limit'; readonly usage: Usage }
  | { readonly kind: 'gone' }; // the worker has no trace of the attempt

// The outside things the attempt read or changed, as entity ids a consumer can join on, in the
// form the facts define. A worker reports them when it can tell.
type Touched = readonly string[];
```

[The facts](./facts.md) owns `Usage` and `ModelUsage`. [The kit](./kit.md#a-worker-and-a-recipe)
owns a worker's declaration, with its `effects`.

### An attempt's states

```text
starting     the claim wrote the attempt; the worker has not answered the start
reconciling  a call's answer is unknown; dispatch reads the worker to learn it
running      the worker reports the attempt going
closing      the worker reported a result; dispatch is writing the entry
succeeded    settled `done`
failed       settled `failed` or `timed-out`
returned     the run waits again, and the attempt spends nothing
cancelled    settled `cancelled`
```

### The store

The server's store holds these tables. The first version starts from an empty store.

```text
items             key, type, title, body, fields, version (ItemVersion), filed_by, state
history           item, sequence, entry (HistoryEntry); append-only
item_evaluations  as the engine defines it
wanted_runs       as the engine defines it
attempts          attempt_id, item, key, attempt, recipe, version, state, session, recorded,
                  input, usage, touched, claimed_at, history_at_claim, started_at
seats             limit, attempt_id; one row per seat held
versions          hash, role (live, draft), bundle, manifest, put_by, expires_at
outbox            sequence, fact, sent; as the record defines it
cursors           consumer (a sink or a reporter), sequence
```

## Constraints

**The claim**

- The claim runs in one store transaction: it reads wanted runs, takes seats, writes the attempt and
  its facts, and removes the wanted run, or it writes nothing.
- The claim walks pools in the order the live version lists them. In a pool, it walks wanted runs in
  ascending `sort_key`, as [the engine](./engine.md#what-is-stored-per-item) stores it. The claim
  runs no deployment code.
- A wanted run belongs to the first pool whose `takes` matches its bag. [The check](./kit.md) faults
  a flow's handle that no pool can take, judged on `type`, `step`, `recipe` and `worker`. A
  run that still matches no pool, because a pool takes on another field, is never claimed, and the
  runner's status lists it.
- A run is claimed only when every limit whose `counts` matches its bag has a free seat. The claim
  takes a seat in each.
- A run that a limit blocks leaves the runs behind it in the pool free to be claimed.
- The claim skips every wanted run of an item whose stored evaluation is stale.
- A claim adds 1 to the item's change count, as [the engine](./engine.md#what-is-stored-per-item)
  defines it, so the item's other wanted runs wait for its next evaluation.
- Every claim takes the key's next display number, a returned one included. [The
  facts](./facts.md#what-a-fact-names) defines the number and the budget of attempts.
- The claim evaluates no flow and reads no history.
- A seat is held from the claim until the attempt settles.
- A change of a limit applies to the next claim. An attempt keeps a seat it holds until it gives the
  seat up.
- The claim's p99 is under 50 ms at 5,000 open items with 500 wanted runs. A benchmark in the
  store's package fails above it.

**Attempts and the worker**

- Dispatch parses a `done` reading through [the evaluator](./versions.md),
  with the outcome's schema in the version the attempt was claimed under. A value the schema
  refuses, or an outcome the step lacks, settles the attempt as `failed`.
- An attempt that passes its recipe's `timeoutMinutes` is stopped, and settles as `timed-out`.
- A start that the worker refuses for `capacity` or `host-unavailable` ends the attempt as returned:
  dispatch puts the wanted run back, writes a fact that records the return, and spends no attempt.
  Dispatch claims nothing from that pool for 1 minute, doubling per return in a row up to 15
  minutes.
- An attempt whose reading is `usage-limit` is returned the same way, with the reason
  `usage-limit` and the same back-off. Its usage goes on the `attempt.returned` fact.
- An attempt whose worker answers `gone`, such as after a server restart, is returned with the
  reason `lost`. The next attempt starts from the run's input, and dispatch asks no worker to restore
  the lost one.
- A return writes no history entry and spends none of the recipe's `attempts`. The recipe's
  `returnedMax` bounds the returns, as [the engine](./engine.md#constraints) defines, so a
  worker that loses every attempt holds its item.
- A start refused for any other cause settles the attempt as `failed`.
- Each settle writes the attempt's history entry, its facts, its freed seats and the item's change
  count in one transaction.
- Dispatch forgets an item's attempts when the item ends, and never before, so a later run can
  continue any earlier session.
- A worker whose `continues` names a session it no longer has starts the attempt fresh from its
  input, and sets `fresh: 'true'` in `recorded`, so the start's fact records the fresh start.
- A start that answers `unknown` leaves the attempt `reconciling`. Dispatch reads it: a `gone`
  reading sends the start again under the same `attemptId`, which a worker answers with the first
  start's answer when that start reached it, and any other reading moves the attempt on from it.
- Usage on a reading replaces the attempt's stored usage. Dispatch ignores a total lower than the
  stored one.
- A worker never asks a person anything mid-run. A step that needs a person ends with an outcome
  that says so, and the flow takes it from there, as
  [reports and messages](./messages.md) defines.
- The `touched` ids of a `done` or `failed` reading are stored with the attempt and written to its
  settle fact.

**Cancel**

- A `cancel` entry for a key with a wanted run and no attempt removes the wanted run.
- A `cancel` entry for a key with an attempt going stops the attempt through the worker, and the
  attempt settles as `cancelled`. What the attempt already wrote outside boxxy stays.
- The store's order decides between a cancel and a result. A result whose settle commits before the
  `cancel` entry stands, and the cancel changes nothing. Once the `cancel` entry commits, the
  attempt settles as `cancelled` whatever the worker reports next, and dispatch keeps only that
  report's usage.
- A person cancels a run the same way: the call writes the `cancel` entry.

**An item on a draft**

- An attempt for an item on a draft starts on a worker whose `effects` is `write` only when the
  server's configuration gives that worker a try target. Dispatch passes the target in the start. A
  deployment has no way to set it.
- With no try target, dispatch settles the attempt as `failed`, with the reason `write refused on a
  draft`, and calls no worker.
- Dispatch applies the rule whatever the flow and the recipe declare, and before every start.
- An item on a draft takes seats in the live version's limits, like any item.

## Decisions

- **A person is never a worker.** A person is never claimed, holds no seat and can't be stopped, so
  a wait on a person is a flow awaiting a message, which the record times.
- **A run belongs to its item,** so an item's end cancels what it left going.
- **boxxy hosts no agent.** A worker's host runs each session, and dispatch learns its state through
  the port.

## Designer's calls and assumptions

- **A run sits in the first pool that takes it.** One run in two queues could be claimed twice over,
  and the pool list then reads top to bottom as a priority order. The option turned down is a check
  that refuses overlapping pools.
- **A worker reports the outside ids it touched when it can tell,** and never has to. A worker that
  can't tell what it touched still runs; the record then joins its attempt to nothing outside.
- **A lost attempt and a usage limit return the run, and spend no attempt.** Neither is the work's
  fault, so neither uses up a key that a person then retries by hand. `returnedMax` stops a worker
  that loses every attempt from looping.
- **A worker promises only to start a lost attempt again from its input.** A worker that can do
  better does so inside its own `start`. The option turned down is a restore call on the port, which
  every worker would have to implement.
- **What a worker records at a start is a bag of text.** The core passes it back for a rerun and
  puts it in the record, and reads none of it. The option turned down is a commit and an image
  digest as fields of the core.
- **A worker's effects are one word, `read` or `write`.** The rule for drafts needs to know only
  whether an attempt can change something outside boxxy. The option turned down is an effect per
  tool the worker gives its agent, which boxxy can't see.
- **The capacity back-off is per pool.** When pools split by worker, a full host slows its own pools
  and no others.
- **Assumes a worker can make a start idempotent by the attempt id.** `worker-agent-sdk` keys the
  worktree and the query by it. For a host that takes no such key, the builder makes its adapter
  look the attempt up before it starts one.

## Accepted risks

- **A cancelled attempt leaves what it pushed.** It reaches the owner as a branch or a pull request
  with no item going. The record names the attempt and its last reading, and the owner closes what
  was left.
- **A run returned more often than its recipe's `returnedMax` holds,** even when each return was a
  full host or a usage limit and not the work's fault. It reaches the owner as an item on hold with
  `returns used up`. The owner retries the key.
- **A worker that never reports a result keeps its seat until the timeout.** It reaches the owner as
  a full limit. The runner's status shows each attempt and its last activity, and the owner stops
  the attempt.
- **Work waits while an account is over its usage limit.** Each claim returns at the limit, and the
  pool's back-off tries again up to every 15 minutes. A limit that outlasts a run's `returnedMax`
  holds that run. It reaches the owner as a pool that claims nothing, then as items on hold with
  `returns used up`, and the runner's status shows the returns and their reason. The owner retries
  the items after the reset.

## Builder decides

- The names of internal functions and files.
- The tick's period, and the order of reads inside one tick.
- The index the pool walk reads.
- The moves between an attempt's states, provided each state above keeps its meaning.
- The column types and indexes of each table, and the columns no doc names.

## Out of scope

- How a flow is evaluated and what a wanted run holds: [the engine](./engine.md).
- The facts dispatch writes: [the facts](./facts.md).
- The workers boxxy ships, the server install, and the try target of GitHub:
  [plug-ins](./plugins.md).
- Filing a try, and what a try may start from: [developing a deployment](./dev-loop.md).
- Suspending an attempt, such as until an account's usage limit resets. A worker never sleeps: an
  attempt runs until it settles, and keeps its seat throughout.
- Routing a run between several accounts or hosts by spare capacity.
