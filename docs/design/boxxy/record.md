# The record

- **Decision records:** [0013](../../decisions/0013-one-write-path-per-fact.md)

boxxy emits one ordered stream of facts about every item, run and attempt. Any consumer can read
it, such as a telemetry store, a trace exporter or a dashboard. The record is a published contract,
like a step's outcomes, so a consumer written against one version keeps working on the next. The
owner reads it to see what each piece of work cost, where it waited, and why it ran.

## Shape

```mermaid
flowchart LR
  change[a change to the store] -->|"same transaction"| outbox[(outbox)]
  outbox -->|"batches, in sequence"| sender
  sender -->|"FactSink.send"| sink1[telemetry store]
  sender -->|"FactSink.send"| sink2[trace exporter]
```

## Contracts

### Sending facts

A consumer is an adapter behind the fact sink port. The sender gives it batches in sequence.

```ts
const answer = await sink.send(facts);
// → { kind: 'stored' }
//   or { kind: 'retry', reason: 'timeout' }
//   or { kind: 'refused-batch', status: 422, reason: 'unknown envelope version' }
```

```ts
// @boxxy/model. Adapters: one per consumer, and an in-memory sink among the repo's test helpers.
interface FactSink {
  // unique in the server's configuration; the sender stores one cursor under it
  readonly name: string;

  // one batch, in the order given; the sink never sees a batch split or reordered
  send(facts: readonly Fact[]): Promise<SinkAnswer>;
}

type SinkAnswer =
  | { readonly kind: 'stored' }
  | { readonly kind: 'retry'; readonly reason: string } // the batch may or may not be stored
  | { readonly kind: 'refused-batch'; readonly status: number; readonly reason: string }
  | { readonly kind: 'refused-sink'; readonly status: number; readonly reason: string };
```

List the sinks by name in the server's configuration.

### The envelope

```ts
// @boxxy/model
interface Envelope<Type extends string> {
  // The fact's place in the stream, from the outbox. It rises by one per fact, with no gap, and
  // it is the only order a consumer may rely on.
  readonly sequence: number;
  readonly type: Type;

  // the item's key, or null for a fact about no item, such as `version.loaded`
  readonly item: string | null;

  // when the server wrote the fact; for display and for durations, never for order
  readonly at: string;

  // the hash of the deployment version the fact was decided under; the engine defines the hash
  readonly version: string;

  // true for a fact about a try item
  readonly try: boolean;
}
```

### The facts

```ts
// @boxxy/model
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
  | AttemptAsked
  | AttemptAnswered
  | AttemptSlept
  | AttemptWoke
  | AttemptResumed
  | AttemptSettled
  | LeverRecorded
  | DecisionRecorded
  | VersionLoaded
  | DraftPut
  | DraftExpired;

interface ItemFiled extends Envelope<'item.filed'> {
  readonly kind: string;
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
}

// An evaluation asked for a run that the item's stored evaluation did not hold.
interface RunWanted extends Envelope<'run.wanted'> {
  readonly run: RunRef;

  // The sequence of the fact that caused the evaluation: `item.filed`, `item.edited`, a fact of
  // an attempt, `item.ended` of an item this one filed, `lever.recorded` or `version.loaded`.
  readonly trigger: number;

  // Every key that evaluation read, with the sequence of the history entry that gave the key its
  // result, or null for a key with none. With `trigger`, it answers why the run exists.
  readonly reads: readonly { readonly key: string; readonly sequence: number | null }[];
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

// The worker refused the start for `capacity` or `host-unavailable`. The run waits again. The
// attempt keeps its number, and spends none of the recipe's attempts.
interface AttemptReturned extends Envelope<'attempt.returned'> {
  readonly attempt: AttemptRef;
  readonly reason: string;
}

interface AttemptStarted extends Envelope<'attempt.started'> {
  readonly attempt: AttemptRef;

  // the bag of text the worker recorded at the start, as dispatch defines; the core reads none of it
  readonly recorded: Readonly<Record<string, string>>;
}

interface AttemptAsked extends Envelope<'attempt.asked'> {
  readonly attempt: AttemptRef;
}

interface AttemptAnswered extends Envelope<'attempt.answered'> {
  readonly attempt: AttemptRef;
  readonly by: string;
}

interface AttemptSlept extends Envelope<'attempt.slept'> {
  readonly attempt: AttemptRef;
  readonly reason: string;
}

interface AttemptWoke extends Envelope<'attempt.woke'> {
  readonly attempt: AttemptRef;
}

// The attempt took a seat again, after an answer or a wake. It held none while it asked or slept.
interface AttemptResumed extends Envelope<'attempt.resumed'> {
  readonly attempt: AttemptRef;
  readonly seats: readonly string[];
}

interface AttemptSettled extends Envelope<'attempt.settled'> {
  readonly attempt: AttemptRef;
  readonly how: Settled;

  // a hash of the outcome's value, for `done`; null for every other end
  readonly valueHash: string | null;
  readonly usage: Usage;
}

// How an attempt ended. The one definition: a history entry holds the same type, beside the value.
type Settled =
  | { readonly kind: 'done'; readonly outcome: string }
  | { readonly kind: 'failed'; readonly cause: string }
  | { readonly kind: 'lost' }
  | { readonly kind: 'timed-out' }
  | { readonly kind: 'cancelled' };

// A person changed what runs or when: a retry, a defer, an expedite, a release.
interface LeverRecorded extends Envelope<'lever.recorded'> {
  readonly lever: string;
  readonly by: string;
  readonly key: string | null;
}

// Why the claim picked this run over the others that waited.
interface DecisionRecorded extends Envelope<'decision.recorded'> {
  readonly attempt: AttemptRef;
  readonly pool: string;
  readonly waiting: number; // runs in the pool at the pick
  readonly signals: Readonly<Record<string, number>>; // the planning signals that ordered it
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
```

### What a fact names

```ts
// @boxxy/model
interface RunRef {
  readonly kind: string;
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

// Everything that decides how the attempt behaves, by version or hash, never by content.
interface RanWith {
  readonly recipe: string;
  readonly recipeHash: string; // over the recipe's worker, settings and rules
  readonly worker: string;

  // the version of each thing the recipe's settings name, such as a prompt file or a skills
  // source: the name the worker gives it, and a commit or a content hash
  readonly inputs: Readonly<Record<string, string>>;

  readonly inputHash: string; // over the step input the flow passed
}

type Usage =
  // one entry per model the attempt called, for this attempt alone; empty when it called none
  | { readonly kind: 'reported'; readonly models: readonly ModelUsage[] }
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
| What ran     | item, kind, flow, step, key, recipe, worker, attempt number            | `AttemptRef`, `RanWith`                          |
| When         | wanted, claimed, started, ended                                        | `at` of `run.wanted` and the three attempt facts |
| How long     | queue time (wanted to claimed), start time, run time                   | differences of those                             |
| Time away    | a person's delay, and time asleep with no seat                         | asked to answered, and slept to woke             |
| Seat wait    | the wait for a seat after an answer or a wake                          | answered or woke, to resumed                     |
| With what    | deployment version, recipe hash, input versions, the worker's bag      | `version`, `RanWith`, `attempt.started`          |
| At what cost | tokens by model                                                        | `usage`                                          |
| How it ended | the outcome, or failed, lost, timed out or cancelled                   | `attempt.settled`                                |
| Why it ran   | the fact that caused the evaluation, and the keys it read              | `trigger` and `reads` of `run.wanted`            |
| Why then     | the pool, the signals and the seats at the pick                        | `decision.recorded`, `attempt.claimed`           |
| Is it real   | whether the item is a try                                              | `try`                                            |

## Constraints

- A fact is written in the same transaction as the rows it describes. A change that rolls back
  leaves no fact, and a change that commits leaves every one of its facts.
- One function writes each fact type. No second code path emits it.
- `sequence` rises by one per fact with no gap, in commit order.
- The sender stores one cursor per sink name: the last sequence that sink stored. It gives each
  sink the facts after its cursor in `sequence` order, and never skips one.
- A sink with no stored cursor starts at the oldest fact the outbox holds, after a restart too. The
  runner's status shows each sink's cursor and the oldest sequence the outbox holds.
- A sink that answers `retry` gets the same batch again. A fact reaches a sink at least once, so a
  consumer drops a `sequence` it already holds.
- A `refused-batch` or `refused-sink` answer stops that sink's stream at the batch, and
  the runner's status shows the sink, the sequence and the reason. The other sinks carry on. The
  sink's cursor stays, and the sender resumes from it at the next start of the server.
- The server never deletes a fact before every configured sink has stored it.
- Every `attempt.claimed` is followed by one `attempt.returned` or one `attempt.settled` with the
  same `attemptId`, and never both.
- A fact holds no prompt text, no step input and no outcome value. It holds a version, a commit or
  a hash of each.
- `inputTokens` includes cached tokens. A worker whose host reports input tokens without them adds
  the two cache counts before it reports.
- `usage` counts one attempt's model calls alone, in a continued session too. A worker that cannot
  read them, or cannot separate them, reports `unavailable`, never an empty list and never zeros.
- An attempt by a person produces the same facts as an attempt by an agent, with `usage` reported
  as an empty list.
- Every fact about a try item, and about a run or an attempt of one, has `try: true`.
- `trigger` names a fact with a lower `sequence`: one about the same item, the `item.ended` of an
  item it filed, a `version.loaded`, or the parent's fact for an item a flow filed.
- A fact the engine writes takes its `trigger` and `reads` from the item's stored evaluation, which
  [the engine](./engine.md) defines.
- A later version of boxxy may add a fact type, and may add a field to an existing type. It never
  removes a field, never changes a field's type or meaning, and never reuses a type name for
  another meaning.
- A consumer ignores a fact type it does not know, and a field it does not know.
- A check in CI fails when a change removes or narrows a field of a fact type against the last
  released schema.

## Decisions

- **boxxy emits facts and stores no telemetry.** Consumers build the reports, cost queries and
  traces.
- **A step a person runs is recorded like any other,** so the owner's own time is measured with
  no extra mechanism.
## Designer's calls and assumptions

- **Order is the outbox sequence.** Two servers' clocks, or one clock that steps back, would
  reorder facts sorted by time. The option turned down is ordering by `at`.
- **One fact per moment of an attempt.** A consumer sees a claim when it happens, and an attempt
  that never settles still leaves its start. The option turned down is one summary fact at the end.
- **The token names are OpenTelemetry's,** and boxxy takes nothing else from that standard, which
  has no convention for work that queues for hours or waits on a person.
- **`run.wanted` carries the trigger and the reads.** One link cannot name a run that waits on two
  results, or one that a version load caused. Both are known when the run first appears.
- **A trace exporter maps an item to a trace, an attempt to a span, and `trigger` to a span
  link.** It builds each span when the attempt settles, since an open span cannot be exported.
- **Assumes each agent worker can report tokens by model for one attempt.** The agent host
  exports a usage event per model request. Before building usage capture, the builder confirms
  the worker can read those events for one session, summed by model, and can leave out the
  requests of an earlier attempt in a continued session. When it cannot do either, the worker
  reports `unavailable` for those attempts and the builder says so in the pull request.
- **Assumes the worker host can report the image digest and the commit a workspace started at.**
  The host pins a commit when it clones a workspace. The builder checks that the host returns it.
  When it does not, the worker resolves the commit before it starts the attempt, and leaves the
  image digest out of the bag. Each worker plug-in names its bag's keys, as
  [`worker-agent-sdk`](./plugins.md#worker-agent-sdk) does.

## Accepted risks

- **A sink that stays down grows the outbox.** It reaches the owner, who sees the sink and the
  backlog in the runner's status, and fixes or removes the sink.
- **A sink added later misses the facts the outbox no longer holds.** It reaches the owner, who
  sees in the runner's status that the oldest sequence held is above 1. The sinks present from the
  first fact hold those facts, and the owner copies them from one.

## Builder decides

- The outbox table's columns and the batch size.
- How long a sent fact stays in the outbox, at 7 days or more, so a sink added later reads recent
  history.

## Out of scope

- Reports, such as cost to land an item or time per step. A consumer builds them from the facts.
