# The record

- **Decision records:** [0013](../../decisions/0013-one-write-path-per-fact.md)

boxxy emits one ordered stream of facts about every item, run and attempt. Any consumer reads it:
a telemetry store, a trace exporter, a dashboard. The record is a published contract, like a
step's outcomes, so a consumer written against one version keeps working on the next. It is how
the owner sees what each piece of work cost, where it waited, and why it ran.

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
// @boxxy/model. Adapters: one per consumer, and an in-memory sink in @boxxy/testing.
interface FactSink {
  // one batch, in the order given; the sink never sees a batch split or reordered
  send(facts: readonly Fact[]): Promise<SinkAnswer>;
}

type SinkAnswer =
  | { readonly kind: 'stored' }
  | { readonly kind: 'retry'; readonly reason: string } // the batch may or may not be stored
  | { readonly kind: 'refused-batch'; readonly status: number; readonly reason: string }
  | { readonly kind: 'refused-sink'; readonly status: number; readonly reason: string };
```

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

  // the content hash of the deployment version the fact was decided under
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
  | AttemptStarted
  | AttemptAsked
  | AttemptAnswered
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
    | { readonly by: 'flow'; readonly parent: string; readonly causedBy: number };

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

// The flow asked for a run that the history did not hold.
interface RunWanted extends Envelope<'run.wanted'> {
  readonly run: RunRef;

  // The sequence of the fact that made the flow want this run: the settled attempt it read, the
  // filing, or a person's lever. It answers why the run exists.
  readonly causedBy: number;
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

interface AttemptStarted extends Envelope<'attempt.started'> {
  readonly attempt: AttemptRef;

  // what only the worker knows once it starts; null when the worker has no such thing
  readonly imageDigest: string | null;
  readonly startCommit: string | null;
}

// The worker put a question to a person, and the attempt waits.
interface AttemptAsked extends Envelope<'attempt.asked'> {
  readonly attempt: AttemptRef;
}

interface AttemptAnswered extends Envelope<'attempt.answered'> {
  readonly attempt: AttemptRef;
  readonly by: string;
}

interface AttemptSettled extends Envelope<'attempt.settled'> {
  readonly attempt: AttemptRef;
  readonly how: Settled;
  readonly endCommit: string | null;

  // one entry per model the attempt called; empty for a worker that calls none
  readonly usage: readonly ModelUsage[];
}

type Settled =
  | { readonly kind: 'done'; readonly outcome: string; readonly valueHash: string }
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
  readonly commit: string;
  readonly channel: 'live' | 'draft';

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

interface AttemptRef extends RunRef {
  readonly number: number; // 1 for the first attempt under the key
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

// The token names follow OpenTelemetry's model usage conventions.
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

A consumer joins the facts of one attempt on `item`, `key` and `number`, and has:

| Question     | Answer                                                                 | From                                             |
| ------------ | ---------------------------------------------------------------------- | ------------------------------------------------ |
| What ran     | item, kind, flow, step, key, recipe, worker, attempt number            | `AttemptRef`, `RanWith`                          |
| When         | wanted, claimed, started, ended                                        | `at` of `run.wanted` and the three attempt facts |
| How long     | queue time (wanted to claimed), start time, run time, a person's delay | differences of those, and of asked to answered   |
| With what    | deployment version, recipe hash, input versions, image, start commit   | `version`, `RanWith`, `attempt.started`          |
| At what cost | tokens by model                                                        | `usage`                                          |
| How it ended | the outcome, or failed, lost, timed out or cancelled; the end commit   | `attempt.settled`                                |
| Why it ran   | the fact that made the flow want the run                               | `causedBy` of `run.wanted`                       |
| Why then     | the pool, the signals and the seats at the pick                        | `decision.recorded`, `attempt.claimed`           |
| Is it real   | whether the item is a try                                              | `try`                                            |

## Constraints

- A fact is written in the same transaction as the rows it describes. A change that rolls back
  leaves no fact, and a change that commits leaves every one of its facts.
- One function writes each fact type. No second code path emits it.
- `sequence` rises by one per fact with no gap, in commit order.
- The sender gives each sink its facts in `sequence` order, and never skips one.
- A sink that answers `retry` gets the same batch again. A fact reaches a sink at least once, so a
  consumer drops a `sequence` it already holds.
- A sink that answers `refused-batch` stops that sink's stream at the batch, and the runner's
  status shows the sink, the sequence and the reason. The other sinks carry on.
- No fact is deleted before every configured sink has stored it.
- A fact holds no prompt text, no step input and no outcome value. It holds a version, a commit or
  a hash of each.
- `inputTokens` includes cached tokens. A worker whose host reports input tokens without them adds
  the two cache counts before it reports.
- A worker that cannot report usage reports an empty list, never zeros for a model.
- An attempt by a person produces the same facts as an attempt by an agent, with an empty `usage`.
- Every fact about a try item, and about a run or an attempt of one, has `try: true`.
- `causedBy` names a fact with a lower `sequence` about the same item, or the parent's fact for an
  item a flow filed.
- A later version of boxxy may add a fact type, and may add a field to an existing type. It never
  removes a field, never changes a field's type or meaning, and never reuses a type name for
  another meaning.
- A consumer ignores a fact type it does not know, and a field it does not know.
- A check in CI fails when a change removes or narrows a field of a fact type against the last
  released schema.

## Decisions

- **The record is a published contract.** Its changes are additive, and a change of meaning takes
  a new type name.
- **boxxy emits facts and stores no telemetry.** Reports, cost queries and traces belong to
  consumers.
- **Any consumer can read the record.** The telemetry store is one sink among others.
- **A step a person runs is recorded like any other,** so the owner's own time is measured with
  no extra mechanism.
- **A fact carries versions, not content.** Prompts, skills and memory live outside boxxy, and the
  record says which versions each attempt ran with.

## Designer's calls and assumptions

- **Order is the outbox sequence.** Two servers' clocks, or one clock that steps back, would
  reorder facts sorted by time. The option turned down is ordering by `at`.
- **The token names are OpenTelemetry's.** They are the names a consumer most likely already
  knows. boxxy takes the names and nothing else from that standard, which is experimental and has
  no convention for work that queues for hours or waits on a person.
- **One fact per moment of an attempt, not one fact per attempt.** A consumer sees a claim when it
  happens, and an attempt that never settles still leaves its start. The option turned down is a
  single summary fact at the end.
- **`run.wanted` carries the cause.** The engine knows which history entry it read when a run
  first appeared, so the link is recorded when it is known and never rebuilt by a consumer.
- **A trace exporter maps an item to a trace, an attempt to a span, and `causedBy` to a span
  link.** It builds each span when the attempt settles, since a span that lasts hours cannot be
  exported while it is open. Queue time is a second span, or attributes, at the exporter's choice.
- **Assumes each agent worker can report tokens by model for one session.** The agent host
  exports a usage event per model request. Before building usage capture, the builder confirms
  the worker can read those events for one session, summed by model. When it cannot, the worker
  reports an empty list and the builder says so in the pull request.
- **Assumes the worker host can report the image digest and the commit a workspace started at.**
  The host pins a commit when it clones a workspace. The builder checks that the host returns it.
  When it does not, the worker resolves the commit before it starts the attempt, and reports a
  null image digest.

## Accepted risks

- **A consumer sees a fact twice after a `retry`.** It reaches the consumer's author, who sees a
  duplicate `sequence` and drops it.
- **A sink that stays down grows the outbox.** It reaches the owner, who sees the sink and the
  backlog in the runner's status, and fixes or removes the sink.

## Builder decides

- The outbox table's columns and the batch size.
- How long a sent fact stays in the outbox, at 7 days or more, so a sink added later can read
  recent history.
- The wording of each `reason`.
- How the schema check in CI stores the last released schema.

## Out of scope

- Reports, such as cost to land an item or time per step. A consumer builds them from the facts.
- Storing transcripts. A worker keeps its own, and a fact names it by reference.
- A verdict on an experiment. The record gives the data, as
  [developing a deployment](./dev-loop.md) says.
