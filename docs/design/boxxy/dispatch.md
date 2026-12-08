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
  person -->|"answer, retry"| store
```

## Contracts

### The claim

```ts
const claimed = await claimNext({ store, policy, now });
// → { kind: 'claimed', attemptId: 'at_7k2', item: 'bx-412', key: 'build/2', pool: 'build' }
//   or { kind: 'none', waiting: 14, blocked: [{ limit: 'agent-sessions', waiting: 9 }] }
```

```ts
// dispatch module. `policy` is the live version's limits and pools, with the planning signals.
type Claimed =
  // `resumed`: an attempt that asked or slept took a seat again
  | { readonly kind: 'claimed' | 'resumed'; readonly attemptId: string; readonly item: string; readonly key: string; readonly pool: string }
  | {
      readonly kind: 'none';
      readonly waiting: number; // wanted runs and resuming attempts that took no seat
      readonly blocked: readonly { readonly limit: string; readonly waiting: number }[];
    };
```

### The field bag

Each wanted run carries one bag, built when the server stores the run. [A limit and a
pool](./kit.md#limits-and-pools) match on it, and so do the planning signals. A later row wins over
an earlier one of the same name.

```text
…          each of the item's fields that is text, a number or a boolean, as text
…          each field of the run's `start`
kind       the item's kind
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
  settings: { agent: 'boxxy', model: 'claude-opus-5-5', effort: 'medium', prompt: 'prompts/build-bug-v1.md' },
  input: { plan: null, findings: [] },
  context: { item: 'bx-412', title: 'Fix the parser', fields: { repo: 'acme/widgets' } },
  continues: null,
  tryTarget: null,
  rerun: null,
});
// → { kind: 'started', session: 'ses_91', recorded: { startCommit: '9f2c…', imageDigest: 'sha256:…' } }
//   or { kind: 'refused', cause: 'capacity', reason: 'no free slot on the target' }
```

```ts
// model lib. Adapters: one per worker a plug-in declares, such as an agent session host, a function in
// the server, and a person's queue; a scripted worker in the repo's tests.
// Every call is safe to send twice. After a call that failed with no answer, dispatch reads the
// attempt before it calls again.
interface WorkerPort {
  start(request: StartRequest): Promise<StartOutcome>;
  read(attempt: HostedAttempt): Promise<Reading>;
  // A person's answer. `stale`: the question is not the attempt's open one, and nothing was sent.
  answer(attempt: HostedAttempt, questionId: string, answer: string): Promise<'sent' | 'stale' | 'gone'>;
  wake(attempt: HostedAttempt): Promise<'woken' | 'gone'>; // resumes an attempt that is asleep
  stop(attempt: HostedAttempt): Promise<'stopped' | 'absent'>; // keeps what the attempt wrote
  forget(attempt: HostedAttempt): Promise<'forgotten' | 'absent'>; // frees what the worker kept
}

interface StartRequest {
  readonly attemptId: string; // the idempotency key: a second start with it starts nothing
  readonly step: string;
  readonly settings: unknown; // the recipe's settings, parsed by the worker's schema
  readonly input: unknown; // parsed by the step's input schema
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
  // `questionId`: the worker's id for this question, new for each one it asks
  | { readonly kind: 'asked'; readonly questionId: string; readonly question: string; readonly usage: Usage }
  // the worker suspended the attempt; `wakeAt` is when the worker wants it woken, when it knows
  | { readonly kind: 'asleep'; readonly wakeAt: number | null; readonly usage: Usage }
  | { readonly kind: 'done'; readonly outcome: string; readonly value: unknown; readonly usage: Usage }
  | { readonly kind: 'failed'; readonly reason: string; readonly usage: Usage }
  | { readonly kind: 'gone' }; // the worker has no trace of the attempt
```

[The record](./record.md) owns `Usage` and `ModelUsage`. [The kit](./kit.md#a-worker-and-a-recipe)
owns a worker's declaration, with its `effects`.

### An attempt's states

```text
starting     the claim wrote the attempt; the worker has not answered the start
reconciling  a call's answer is unknown; dispatch reads the worker to learn it
running      the worker reports the attempt going
asking       the worker asked a question; the attempt waits for a person's answer
sleeping     the worker suspended the attempt
resuming     an answer landed, or a wake is due; the attempt waits for a seat
waking       the attempt has a seat; dispatch sent the answer or the wake
closing      the worker reported a result; dispatch is writing the entry
succeeded    settled `done`
failed       settled `failed`, `lost` or `timed-out`
cancelled    settled `cancelled`
```

### The store

The server's store holds these tables. The first version starts from an empty store.

```text
items             key, kind, title, body, fields, version (ItemVersion), filed_by, state
history           item, sequence, entry (HistoryEntry); append-only
item_evaluations  as the engine defines it
wanted_runs       as the engine defines it
attempts          attempt_id, item, key, attempt, recipe, version, state, session, recorded,
                  input, usage, question_id, claimed_at, started_at
seats             limit, attempt_id; one row per seat held
levers            item, kind (defer, expedite), until
versions          hash, role (live, draft), bundle, manifest, put_by, expires_at
outbox            sequence, fact, sent; as the record defines it
```

## Constraints

**The claim**

- The claim runs in one store transaction: it reads wanted runs, takes seats, writes the attempt and
  its facts, and removes the wanted run, or it writes nothing.
- The claim walks pools in the order the live version lists them. In a pool, it walks resuming
  attempts first, oldest first, then wanted runs in the order of the pool's signals.
- A wanted run belongs to the first pool whose `takes` matches its bag. [The check](./kit.md) faults
  a kind's handle that no pool can take, judged on `kind`, `step`, `recipe` and `worker`. A run that
  still matches no pool, because a pool takes on another field, is never claimed, and the runner's
  status lists it.
- A run is claimed only when every limit whose `counts` matches its bag has a free seat. The claim
  takes a seat in each.
- A run that a limit blocks leaves the runs behind it in the pool free to be claimed.
- The claim skips every wanted run of an item whose stored evaluation is stale.
- A claim adds 1 to the item's change count, as [the engine](./engine.md#what-is-stored-per-item)
  defines it, so the item's other wanted runs wait for its next evaluation.
- Every claim takes the key's next display number, a returned one included. [The
  record](./record.md) defines the number and the budget of attempts.
- The claim evaluates no flow and reads no history.
- A seat is held from the claim until the attempt settles, asks or sleeps. An attempt that is
  `resuming` takes a seat through the claim, by the same limits, before dispatch sends its answer or
  its wake. The claim writes a fact that records the resume.
- A change of a limit applies to the next claim. An attempt keeps a seat it holds until it gives the
  seat up.
- The claim's p99 is under 50 ms at 5,000 open items with 500 wanted runs. A benchmark in the
  store's package fails above it.
- An item with a `defer` lever has no claimable run until the lever's time. An `expedite` lever puts
  its runs first in pools that order by `expedited`.

**Attempts and the worker**

- Dispatch parses a `done` reading through [the evaluator](./versions.md),
  with the outcome's schema in the version the attempt was claimed under. A value the schema
  refuses, or an outcome the step lacks, settles the attempt as `failed`.
- An attempt that passes its recipe's `timeoutMinutes` is stopped, and settles as `timed-out`.
- An attempt whose worker answers `gone` settles as `lost`. The next attempt starts from the run's
  input, and dispatch asks no worker to restore the lost one.
- A start that the worker refuses for `capacity` or `host-unavailable` ends the attempt as returned:
  dispatch puts the wanted run back, writes a fact that records the return, and spends no attempt.
  Dispatch claims nothing from that pool for 1 minute, doubling per refusal in a row up to 15
  minutes.
- A start refused for any other cause settles the attempt as `failed`.
- Each settle writes the attempt's history entry, its facts, its freed seats and the item's change
  count in one transaction.
- Dispatch forgets an item's attempts when the item ends, and never before, so a later run can
  continue any earlier session.
- A run that `continues` a run whose session is gone starts fresh, and its facts record the fresh
  start.
- Usage on a reading replaces the attempt's stored usage. Dispatch ignores a total lower than the
  stored one.
- A reading of `asleep` moves the attempt to `sleeping`. It moves to `resuming` at `wakeAt`, or when
  a person wakes it.

**Questions**

- A worker that asks moves the attempt to `asking`, and dispatch stores the question's id. The item
  shows the question, the key and the step.
- A person's answer writes an `answer` entry and moves the attempt to `resuming`. Once the attempt
  has a seat, dispatch sends the answer with the stored question id, and the attempt is `running`
  when the worker next reports it going.
- A worker sends an answer on only when its question id is the attempt's open question, so an answer
  sent twice lands once. When the worker answers `stale`, dispatch reads the attempt and follows
  that reading.
- An answer or a wake for an attempt whose worker answers `gone` settles the attempt as `lost`.
- A flow never sees a question or an answer. Dispatch records the time an attempt spends `asking`.

**A person as a worker**

- A recipe whose worker is the kit's `person` makes an attempt that waits in that person's queue. It
  takes a seat like any attempt, so a limit of 1 on such a worker gives a person one attempt at a
  time.
- The person settles the attempt with one of the step's outcomes and its value, parsed like any
  result.
- The attempt has no timeout unless its recipe sets one.

**Cancel**

- A `cancel` entry for a key with a wanted run and no attempt removes the wanted run.
- A `cancel` entry for a key with an attempt going stops the attempt through the worker, and the
  attempt settles as `cancelled`. What the attempt already wrote outside boxxy stays.
- A result that lands before the stop is kept, and the cancel changes nothing.
- A person cancels a run the same way: the call writes the `cancel` entry.

**An item on a draft**

- An attempt for an item on a draft starts on a worker whose `effects` is `write` only when the
  server's configuration gives that worker a try target. Dispatch passes the target in the start. A
  deployment has no way to set it.
- With no try target, dispatch settles the attempt as `failed`, with the reason `write refused on a
  draft`, and calls no worker.
- Dispatch applies the rule whatever the flow and the recipe declare, and before every start, answer
  and wake.
- An item on a draft takes seats in the live version's limits, like any item.

## Decisions

- **A person is a kind of worker.** A sign-off and an attended step are runs like any other, so
  their waiting time is recorded with the same fields.
- **A run belongs to its item,** so an item's end cancels what it left going.
- **boxxy hosts no agent.** A worker's host runs each session, and dispatch learns its state through
  the port.

## Designer's calls and assumptions

- **A run sits in the first pool that takes it.** One run in two queues could be claimed twice over,
  and the pool list then reads top to bottom as a priority order. The option turned down is a check
  that refuses overlapping pools.
- **An asking or sleeping attempt gives up its seat, and takes one again through the claim.** A
  question that waits a day on a person would otherwise hold an agent's seat for a day. The option
  turned down is a seat held to the end.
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
- **An attempt lost twice in a row uses up its key.** It reaches the owner as an item on hold with
  `attempts used up`. The owner retries the key.
- **A worker that never reports a result keeps its seat until the timeout.** It reaches the owner as
  a full limit. The runner's status shows each attempt and its last activity, and the owner stops
  the attempt.
- **An attempt stopped at an account's usage limit fails, and spends an attempt.** It reaches the
  owner as items on hold with `attempts used up` while the account is over its limit. The owner
  retries them after the reset.

## Builder decides

- The names of internal functions and files.
- The tick's period, and the order of reads inside one tick.
- How the planning signals are computed and indexed for the pool walk.
- The moves between an attempt's states, provided each state above keeps its meaning.
- The column types and indexes of each table, and the columns no doc names.

## Out of scope

- How a flow is evaluated and what a wanted run holds: [the engine](./engine.md).
- The facts dispatch writes: [the record](./record.md).
- The workers boxxy ships, the server install, and the try target of GitHub:
  [plug-ins](./plugins.md).
- Filing a try, and what a try may start from: [developing a deployment](./dev-loop.md).
- Sleeping an attempt until an account's usage limit resets. It needs a reading that names the limit
  and its reset time, which today's worker host doesn't report.
- Routing a run between several accounts or hosts by spare capacity.
