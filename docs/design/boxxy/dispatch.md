# Dispatch

- **Decision records:** [0001](../../decisions/0001-claims-live-in-the-boxxy-store.md),
  [0005](../../decisions/0005-the-core-stays-generic.md)

Dispatch gives each wanted run a seat and a worker, follows the attempt until it settles, and
writes the result into the item's history. It knows a run by its step name, its recipe and a bag of
text fields. It knows nothing about what the step does.

## Shape

```mermaid
flowchart LR
  wanted[(wanted runs)] --> claim[the claim]
  policy[limits, pools] --> claim
  claim -->|"attempt, seats, facts"| store[(store)]
  claim -->|"start"| worker
  worker -->|"readings"| machine[attempt machine]
  machine -->|"settled"| store
  store -->|"history entry"| engine
  person -->|"answer, retry"| store
```

## Contracts

### The claim

```ts
const claimed = await claimNext({ store, policy, now });
// → { kind: 'claimed', attempt: 'at_7k2', item: 'bx-412', key: 'build/2', pool: 'build' }
//   or { kind: 'none', waiting: 14, blocked: [{ limit: 'agent-sessions', waiting: 9 }] }
```

```ts
// dispatch module. `policy` is the live version's limits and pools, with the planning signals.
type Claimed =
  | { readonly kind: 'claimed'; readonly attempt: string; readonly item: string; readonly key: string; readonly pool: string }
  | {
      readonly kind: 'none';
      readonly waiting: number; // wanted runs that no attempt took
      readonly blocked: readonly { readonly limit: string; readonly waiting: number }[];
    };
```

### The field bag

Each wanted run carries one bag, built when the engine stores the run. [A limit and a
pool](./kit.md#limits-and-pools) match on it, and so do the planning signals.

```text
kind       the item's kind
step       the step's name
recipe     the recipe's name
worker     the recipe's worker
version    `live` or `draft`
…          each of the item's fields that is text, a number or a boolean, as text
…          each field of the run's `start`, which wins over an item field of the same name
```

### The worker port

```ts
const started = await worker.start({
  attempt: 'at_7k2',
  step: 'build',
  settings: { agent: 'boxxy', model: 'claude-opus-5-5', effort: 'medium', prompt: 'prompts/build-bug-v1.md' },
  input: { plan: null, findings: [] },
  context: { item: 'bx-412', title: 'Fix the parser', fields: { repo: 'acme/widgets' } },
  continues: null,
});
// → { kind: 'started', session: 'ses_91' }
//   or { kind: 'refused', cause: 'capacity', reason: 'no free slot on the target' }
```

```ts
// model lib. Adapters: one per worker a plug-in declares, such as an agent session host, a job in
// the server, and a person's queue; a scripted worker in the testing package.
interface WorkerPort {
  start(request: StartRequest): Promise<StartOutcome>;
  read(attempt: AttemptRef): Promise<Reading>;

  // sends a person's answer to an attempt that asked
  answer(attempt: AttemptRef, answer: string): Promise<'sent' | 'gone'>;

  // stops the attempt and keeps what it wrote; safe to send twice
  stop(attempt: AttemptRef): Promise<'stopped' | 'absent'>;

  // frees whatever the worker kept for the attempt, such as a session; safe to send twice
  forget(attempt: AttemptRef): Promise<'forgotten' | 'absent'>;
}

interface StartRequest {
  readonly attempt: string; // also the idempotency key: a second start with it starts nothing
  readonly step: string;
  readonly settings: unknown; // the recipe's settings, parsed by the worker's schema
  readonly input: unknown; // parsed by the step's input schema
  readonly context: RunContext;

  // the attempt whose session this one picks up, when the run's `continues` names a run
  readonly continues: AttemptRef | null;
}

// what the core knows of the item, for a worker that needs it, such as to name a session
interface RunContext {
  readonly item: string;
  readonly title: string;
  readonly fields: Readonly<Record<string, string>>;
  readonly draft: string | null; // the draft's hash, for an item on a draft
}

interface AttemptRef {
  readonly attempt: string;
  readonly session: string | null; // the worker's own name for what runs the attempt
}

type StartOutcome =
  | { readonly kind: 'started'; readonly session: string | null }
  | { readonly kind: 'refused'; readonly cause: 'capacity' | 'host-unavailable' | 'other'; readonly reason: string }
  | { readonly kind: 'unknown'; readonly reason: string }; // the call failed with no answer

type Reading =
  | {
      readonly kind: 'going';
      readonly lastActivityAt: number;
      readonly usage: readonly ModelUsage[];
      // set when the worker stopped at an account's usage limit
      readonly usageLimitResetsAt: number | null;
    }
  | { readonly kind: 'asked'; readonly question: string; readonly usage: readonly ModelUsage[] }
  | { readonly kind: 'asleep' } // the worker suspended the attempt and can wake it
  | { readonly kind: 'done'; readonly outcome: string; readonly value: unknown; readonly usage: readonly ModelUsage[] }
  | { readonly kind: 'failed'; readonly reason: string; readonly usage: readonly ModelUsage[] }
  | { readonly kind: 'gone' }; // the worker has no trace of the attempt

// running totals for the attempt, by model
interface ModelUsage {
  readonly model: string;
  readonly inputTokens: number; // cached tokens included
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
}
```

A plug-in adds one more field to [a worker's declaration](./kit.md#a-worker-and-a-recipe):

```ts
// kit
readonly effects?: 'read' | 'write'; // `write` when left out
```

### An attempt's states

```text
starting     the claim wrote the attempt; the worker has not answered the start
reconciling  the start's answer is unknown; dispatch reads the worker to learn it
running      the worker reports the attempt going
asking       the worker asked a question; the attempt waits for a person's answer
sleeping     the worker suspended the attempt
waking       dispatch asked the worker to resume it
closing      the worker reported a result; dispatch is writing the entry
succeeded    settled `done`
failed       settled `failed`, `lost` or `timed-out`
cancelled    settled `cancelled`
```

## Constraints

**The claim**

- The claim runs in one store transaction: it reads wanted runs, takes seats, writes the attempt
  and its facts, and removes the wanted run, or it writes nothing.
- The claim walks pools in the order the live version lists them. In a pool, it walks wanted runs
  in the order of the pool's signals.
- A wanted run belongs to the first pool whose `takes` matches its bag. The deployment check
  faults a run that no pool takes.
- A run is claimed only when every limit whose `counts` matches its bag has a free seat. The claim
  takes a seat in each.
- A run that a limit blocks leaves the runs behind it in the pool free to be claimed.
- A seat is held from the claim until the attempt settles. An attempt that is `asking` or
  `sleeping` holds no seat, and takes one again before it goes on.
- The claim evaluates no flow and reads no history.
- The claim's p99 is under 50 ms at 5,000 open items with 500 wanted runs. A benchmark in the
  store's package fails above it.
- An item with a lever of `defer` has no claimable run until the lever's time. An `expedite` lever
  puts its runs first in pools that order by `expedited`.

**Attempts and the worker**

- Dispatch parses a `done` reading with the step's schema for that outcome. A value the schema
  refuses, or an outcome the step lacks, settles the attempt as `failed`.
- An attempt that passes its recipe's `timeoutMinutes` is stopped, and settles as `timed-out`.
- An attempt whose worker answers `gone` settles as `lost`. The next attempt starts from the run's
  input, and no worker is asked to restore the lost one.
- A start that the worker refuses for `capacity` or `host-unavailable` removes the attempt, puts
  the wanted run back, and spends no attempt. Dispatch claims nothing from that pool for 1 minute,
  doubling per refusal in a row up to 15 minutes.
- A start refused for any other cause settles the attempt as `failed`.
- A reading with `usageLimitResetsAt` puts the attempt to sleep until that time, and dispatch
  claims nothing for that worker until then.
- Each settle writes the attempt's history entry, its facts and its freed seats in one
  transaction, and the engine evaluates the item in that transaction.
- A settled attempt is forgotten on the next tick, unless a wanted or going run continues it.
- A run that `continues` a run whose session is gone starts fresh, and its facts say so.
- Usage on a reading replaces the attempt's stored totals. A lower total than the stored one is
  ignored.

**Questions**

- A worker that asks moves the attempt to `asking`. The item shows the question, the key and the
  step.
- A person's answer writes an `answer` entry, sends the answer to the worker, and moves the
  attempt back to `running`.
- An answer for an attempt whose worker answers `gone` settles the attempt as `lost`.
- No flow sees a question or an answer. The time an attempt spends `asking` is recorded.

**A person as a worker**

- A recipe whose worker is a person makes an attempt that waits in that person's queue. It takes a
  seat like any attempt, so a limit of 1 on such a worker gives a person one at a time.
- The person settles the attempt with one of the step's outcomes and its value, parsed like any
  result.
- The attempt has no timeout unless its recipe sets one.

**Cancel**

- A cancel for a key with a wanted run and no attempt removes the wanted run.
- A cancel for a key with an attempt going stops the attempt through the worker, and the attempt
  settles as `cancelled`. What the attempt already wrote outside boxxy stays.
- A result that lands before the stop is kept, and the cancel changes nothing.
- When an item ends or is closed, each of its going attempts is cancelled the same way.

**An item on a draft**

- An attempt for an item on a draft starts on a worker whose `effects` is `write` only when the
  draft binds that worker to a try target, as [developing a deployment](./dev-loop.md) defines.
  Dispatch otherwise settles the attempt as `failed`, with the reason `write refused on a draft`,
  and no worker is called.
- Dispatch applies the rule whatever the flow and the recipe say, and before every start, wake
  and continue.
- An item on a draft takes seats in the live version's limits, like any item.

## Decisions

- **A person is a kind of worker.** A sign-off and an attended step are runs like any other, so
  their waiting time is recorded with the same fields.
- **A run belongs to its item,** so an item's end cancels what it left going.
- **boxxy hosts no agent.** A worker's host runs each session, and dispatch learns its state
  through the port.

## Designer's calls and assumptions

- **A run sits in the first pool that takes it.** One run in two queues could be claimed twice
  over, and the pool list then reads top to bottom as a priority order. The option turned down is
  a check that refuses overlapping pools.
- **An asking or sleeping attempt gives up its seat.** A question that waits a day on a person
  would otherwise hold an agent's seat for a day. The option turned down is a seat held to the
  end.
- **The worker promises a weak resume.** An attempt that is lost starts again from its input, and
  a worker that can do better does so inside its own `start`. The option turned down is a restore
  call on the port, which every worker would have to implement.
- **A worker's effects are one word, `read` or `write`.** The rule for drafts needs to know only
  whether an attempt can change something outside boxxy. The option turned down is an effect per
  tool the worker gives its agent, which boxxy can't see.
- **The capacity back-off is per pool.** Pools usually split by worker, so a full host slows its
  own pools and no others.
- **Assumes the worker host reports the time a usage limit resets.** Today's session readings
  carry it. The builder checks the reading for a session stopped at the limit. When the time is
  missing, dispatch sleeps the attempt for 30 minutes and reads again.
- **Assumes a worker can take an idempotency key on start.** Today's agent session host does. For
  a worker that can't, the builder makes its adapter look the attempt up before it starts one.

## Accepted risks

- **A cancelled attempt leaves what it pushed.** It reaches the owner as a branch or a pull
  request with no item going. The record names the attempt and its last reading, and the owner
  closes what was left.
- **An attempt lost twice in a row uses up its key.** It reaches the owner as an item on hold with
  `attempts used up`. The owner retries the key.
- **A worker that never reports a result holds its seat until the timeout.** It reaches the owner
  as a full limit. The runner's status shows each attempt and its last activity, and the owner
  stops the attempt.

## Builder decides

- The names of internal functions and files.
- The tick's period, and the order of reads inside one tick.
- How the planning signals are computed and indexed for the pool walk.
- The moves between an attempt's states, provided each state above keeps its meaning.

## Out of scope

- How a flow is evaluated and what a wanted run holds: [the engine](./engine.md).
- The facts dispatch writes: [the record](./record.md).
- The agent session worker, the merge job and the person's queue as software work uses them:
  [the software plug-in](./software.md).
- A try target, and how a draft binds one: [developing a deployment](./dev-loop.md).
- Routing a run between several accounts or hosts by spare capacity.
