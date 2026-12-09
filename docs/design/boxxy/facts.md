# The facts

- **Decision records:** [0013](../../decisions/0013-one-write-path-per-fact.md)

Each fact in [the record](./record.md) says one thing that happened to an item, a run, an attempt
or a deployment version. Its reader is an agent that has only the record, so each fact is complete
and raw, its published schema says what every field means, and every fact joins to the others on an
id: the item's key, the run's key or the attempt's `attemptId`.

## Shape

```mermaid
flowchart LR
  item[item.filed] --> wanted[run.wanted]
  wanted --> claimed[attempt.claimed]
  claimed --> started[attempt.started]
  started --> settled[attempt.settled]
  settled -->|"next evaluation"| wanted
  settled --> ended[item.ended]
```

## Contracts

### The fact types

```ts
// @boxxy/model. Each type extends the record's `Envelope`.
type Fact =
  | ItemFiled
  | ItemEdited
  | ItemHeld
  | ItemEnded
  | RunWanted
  | RunCancelled
  | AttemptClaimed
  | AttemptReturned
  | AttemptStarted
  | AttemptSettled
  | ReportSent
  | MessageReceived
  | RunRetried
  | DecisionRecorded
  | VersionLoaded
  | DraftPut
  | DraftExpired
  | CallRefused;

interface ItemFiled extends Envelope<'item.filed'> {
  readonly itemType: string;
  readonly flow: string;

  // who filed it: a person, a source by name, or a flow of another item
  readonly filedBy:
    | { readonly by: 'person'; readonly who: string }
    | { readonly by: 'source'; readonly source: string }
    | { readonly by: 'flow'; readonly parent: string; readonly trigger: number }; // as on `run.wanted`

  // what the item runs on, set here and never changed: the live version, or one pinned version
  readonly runsOn: 'live' | 'draft';

  // the item a try item copies, or null
  readonly copyOf: string | null;
}

interface ItemEdited extends Envelope<'item.edited'> {
  readonly changed: readonly ('title' | 'body' | 'fields')[];
}

interface ItemHeld extends Envelope<'item.held'> {
  readonly reason: string;

  // the run the hold names, when one run's spent attempts caused it
  readonly key: string | null;
}

interface ItemEnded extends Envelope<'item.ended'> {
  readonly reason: string;
  readonly value: unknown | null; // the value the flow ended with, or null
}

// An evaluation asked for a run that the item's stored evaluation did not hold.
interface RunWanted extends Envelope<'run.wanted'> {
  readonly run: RunRef;

  // The sequence of the fact that caused the evaluation: `item.filed`, `item.edited`, a fact of
  // an attempt, `item.ended` of an item this one filed, `message.received`, `run.retried` or
  // `version.loaded`.
  readonly trigger: number;

  // Every key that evaluation read, with the record sequence of the fact that gave the key its
  // result, or null for a key with none. With `trigger`, it answers why the run exists.
  readonly reads: readonly { readonly key: string; readonly fact: number | null }[];
}

interface RunCancelled extends Envelope<'run.cancelled'> {
  readonly run: RunRef;
  readonly by: 'flow' | 'item-ended' | 'person';
}

interface AttemptClaimed extends Envelope<'attempt.claimed'> {
  readonly attempt: AttemptRef;
  readonly with: RanWith;

  // the limits the attempt took a seat in, and the pool it came from
  readonly seats: readonly string[];
  readonly pool: string;
}

// The attempt ended through no fault of the work, and the run waits again. The attempt keeps its
// number, and spends none of the recipe's attempts.
interface AttemptReturned extends Envelope<'attempt.returned'> {
  readonly attempt: AttemptRef;
  readonly reason: 'capacity' | 'host-unavailable' | 'usage-limit' | 'lost';
  readonly usage: Usage | null; // what the attempt spent before it ended; null when it never started
}

interface AttemptStarted extends Envelope<'attempt.started'> {
  readonly attempt: AttemptRef;

  // the bag of text the worker recorded at the start, as dispatch defines; the core reads none of it
  readonly recorded: Readonly<Record<string, string>>;
}

interface AttemptSettled extends Envelope<'attempt.settled'> {
  readonly attempt: AttemptRef;
  readonly how: Settled;

  // the outcome's value, for `done`; null for every other end
  readonly value: unknown;
  readonly usage: Usage;

  // entity ids of the outside things the attempt read or changed, as `<system>:<type>:<id>` with
  // the outside system's own id, such as `github:pull_request:2214790315` for a pull request;
  // empty when the worker can't tell
  readonly touched: readonly string[];
}

// A flow sent a report.
interface ReportSent extends Envelope<'report.sent'> {
  readonly key: string;
  readonly report: string; // its name in the flow
  readonly value: unknown;
  readonly reporter: string; // the reporter the flow binds it to
}

// A caller sent the item a message.
interface MessageReceived extends Envelope<'message.received'> {
  readonly name: string;
  readonly by: string;
  readonly value: unknown;
}

// How an attempt ended. The one definition: a history entry holds the same type, beside the value.
type Settled =
  | { readonly kind: 'done'; readonly outcome: string }
  | { readonly kind: 'failed'; readonly cause: string }
  | { readonly kind: 'timed-out' }
  | { readonly kind: 'cancelled' };

// A person reopened a used-up key with a fresh budget of attempts.
interface RunRetried extends Envelope<'run.retried'> {
  readonly key: string;
  readonly by: string;
}

// Why the claim picked this run over the others that waited.
interface DecisionRecorded extends Envelope<'decision.recorded'> {
  readonly attempt: AttemptRef;
  readonly pool: string;
  readonly waiting: number; // runs in the pool at the pick
  readonly sortKey: readonly (string | number | boolean | null)[]; // the pool's order for this run
}

interface VersionLoaded extends Envelope<'version.loaded'> {
  readonly commit: string | null; // null for a draft built from an uncommitted working tree
  readonly loadedAs: 'live' | 'draft';

  // the name and hash of every recipe in the version, so a consumer can tell which recipes changed
  readonly recipes: Readonly<Record<string, string>>;
}

interface DraftPut extends Envelope<'draft.put'> {
  readonly owner: string;
  readonly expiresAt: string;
}

interface DraftExpired extends Envelope<'draft.expired'> {}

// The server install's middleware refused a call. Nothing else the call asked for happened.
interface CallRefused extends Envelope<'call.refused'> {
  readonly name: string; // the contract's procedure, such as `item.send`
  readonly caller: string | null; // null when no middleware named one
  readonly target: { readonly item?: string; readonly itemType?: string; readonly run?: string };
  readonly reason: string;
}
```

### What a fact names

```ts
// @boxxy/model
interface RunRef {
  readonly itemType: string;
  readonly flow: string;
  readonly step: string;
  readonly key: string;
}

// The one definition of an attempt's identity.
interface AttemptRef extends RunRef {
  // dispatch's id for the attempt, never reused; a consumer joins an attempt's facts on it
  readonly attemptId: string;

  // The number shown to people. It counts every claim under the key, a returned one included, and
  // never repeats or restarts. The recipe's attempts are a separate count: the attempts that
  // settled with no kept result since the last retry, as the engine defines.
  readonly attempt: number;
}

// Everything that decides how the attempt behaves. Prompts, skills and settings files go by version
// or hash; the step input goes in whole.
interface RanWith {
  readonly recipe: string;
  readonly recipeHash: string; // over the recipe's worker, settings and rules
  readonly worker: string;
  readonly function: string | null; // the function or process a recipe on `fn` or `proc` names

  // each deployment file the recipe's settings name, such as a prompt, by path and the content hash
  // the version stored for it; and each pinned source, such as the skills source, at its pin
  readonly inputs: Readonly<Record<string, string>>;

  readonly input: unknown; // the step input the flow passed
}

type Usage =
  | {
      readonly kind: 'reported';
      // one entry per model the attempt called, for this attempt alone; empty when it called none
      readonly models: readonly ModelUsage[];
      // what the agent's host priced these tokens at, in US dollars, with what the price means;
      // null when the host gives no price
      readonly cost: { readonly usd: number; readonly basis: 'charged' | 'list-price' } | null;
    }
  // the worker could not read this attempt's usage, or could not tell it from an earlier attempt's
  | { readonly kind: 'unavailable' };

// The one definition. The token names follow OpenTelemetry's model usage conventions.
interface ModelUsage {
  readonly provider: string; // gen_ai.provider.name
  readonly model: string; // gen_ai.response.model
  readonly inputTokens: number; // gen_ai.usage.input_tokens; includes the two cache counts below
  readonly outputTokens: number; // gen_ai.usage.output_tokens
  readonly cacheReadInputTokens: number; // gen_ai.usage.cache_read.input_tokens
  readonly cacheWriteInputTokens: number; // gen_ai.usage.cache_write.input_tokens
}
```

### What one settled attempt gives a consumer

A consumer that joins the facts of one attempt on `attemptId` can answer these questions.

| Question     | Answer                                                                 | From                                             |
| ------------ | ---------------------------------------------------------------------- | ------------------------------------------------ |
| What ran     | item, item type, flow, step, key, recipe, worker, attempt number       | `AttemptRef`, `RanWith`                          |
| When         | wanted, claimed, started, ended                                        | `at` of `run.wanted` and the three attempt facts |
| How long     | queue time (wanted to claimed), start time, run time                   | differences of those                             |
| What it hit  | the pull requests, repos and other outside things it touched           | `touched`                                        |
| With what    | deployment version, recipe hash, input versions, the worker's bag      | `version`, `RanWith`, `attempt.started`          |
| At what cost | tokens by model, and the host's price with its basis                   | `usage`                                          |
| How it ended | the outcome, or failed, timed out, cancelled or returned               | `attempt.settled`, `attempt.returned`            |
| Why it ran   | the fact that caused the evaluation, and the keys it read              | `trigger` and `reads` of `run.wanted`            |
| Why then     | the pool, the run's sort key and the seats at the pick                 | `decision.recorded`, `attempt.claimed`           |
| Is it real   | whether the item is a try                                              | `try`                                            |

## Constraints

- One function writes each fact type. No second code path emits it.
- Every `attempt.claimed` is followed by one `attempt.returned` or one `attempt.settled` with the
  same `attemptId`, and never both.
- A fact holds every step input, outcome value, report value and message value whole, so an agent
  reading the record alone can explain a run. It holds no prompt text, skill or transcript: those go
  by version, commit or hash.
- A person's wait shows as the time from a `report.sent` to the `message.received` that answers
  it. The flow's code links the two, so a consumer reads the link from the report's value.
- `inputTokens` includes cached tokens. A worker whose host reports input tokens without them adds
  the two cache counts before it reports.
- `usage` counts one attempt's model calls alone, in a continued session too. A worker that cannot
  read them, or cannot separate them, reports `unavailable`, never an empty list and never zeros.
- A host that gives totals with no split by model gets one `ModelUsage` entry, under the model the
  worker asked for.
- `cost.basis` is `list-price` when the host prices tokens from a catalog, such as for a
  subscription, and `charged` only when the host reports what the provider billed. A price of 0
  that the host gives for an unknown price is `null`.
- Every fact about a try item, and about a run or an attempt of one, has `try: true`.
- `trigger` names a fact with a lower `sequence`: one about the same item, the `item.ended` of an
  item it filed, a `version.loaded`, or the parent's fact for an item a flow filed.
- A fact the engine writes takes its `trigger` and `reads` from the item's stored evaluation, which
  [the engine](./engine.md) defines.

## Designer's calls and assumptions

- **One fact per moment of an attempt.** A consumer sees a claim when it happens, and an attempt
  that never settles still leaves its start. The option turned down is one summary fact at the end.
- **The token names are OpenTelemetry's,** and boxxy takes nothing else from that standard, which
  has no convention for work that queues for hours or waits on a person.
- **`run.wanted` carries the trigger and the reads.** One link cannot name a run that waits on two
  results, or one that a version load caused. Both are known when the run first appears.
- **Assumes each agent worker can report tokens by model for one attempt.** The agent host
  exports a usage event per model request. Before building usage capture, the builder confirms
  the worker can read those events for one session, summed by model, and can leave out the
  requests of an earlier attempt in a continued session. When it cannot do either, the worker
  reports `unavailable` for those attempts and the builder says so in the pull request.
- **Assumes the worker host can report the commit a workspace started at.** The host pins a commit
  when it clones a workspace. The builder checks that the host returns it. When it does not, the
  worker resolves the commit before it starts the attempt. Each worker plug-in names its bag's keys,
  as
  [`worker-agent-sdk`](./plugins.md#worker-agent-sdk) does.

## Builder decides

- The names of internal functions and files.
- The wording of each field's description in the published schema.

## Out of scope

- The envelope, the order of the stream and delivery to sinks: [the record](./record.md).
- Summaries and views, such as cost to land an item, time per step, or a board of live items. A
  consumer builds them from the facts.
