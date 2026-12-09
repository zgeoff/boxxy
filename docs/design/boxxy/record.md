# The record

- **Decision records:** [0013](../../decisions/0013-one-write-path-per-fact.md)

boxxy emits one ordered stream of facts about every item, run and attempt. Any consumer can read
it, such as a telemetry store or a trace exporter. The record is a published contract, like a
step's outcomes, so a consumer written against one version keeps working on the next. Its main
reader is an agent that the owner sets loose on it, to find what each piece of work cost, where it
waited, why it ran, and which part of the factory to change. So the record keeps every raw fact,
documents what each one means, and lets every fact join on an id. boxxy builds no view over it.
This doc owns the stream: the envelope, the order and delivery to sinks.
Each fact type is in [the facts](../../architecture/facts.md).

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

A sink is an adapter behind the fact sink port. The sender gives it batches in sequence.

```ts
const answer = await sink.send(facts);
// → { kind: 'stored' }
//   or { kind: 'retry', reason: 'timeout' }
//   or { kind: 'refused-batch', status: 422, reason: 'unknown envelope version' }
```

```ts
// @boxxy/model. A plug-in's `/server` entry hands its sinks to the server, such as
// `@boxxy/sink-jsonl`; an in-memory sink is among the repo's test helpers.
interface FactSink {
  // unique in the server's configuration; the sender stores one cursor under it
  readonly name: string;

  // one batch, in the order given; the sink never sees a batch split or reordered
  send(facts: readonly Fact[]): Promise<SinkAnswer>; // Fact: the facts
}

type SinkAnswer =
  | { readonly kind: 'stored' }
  | { readonly kind: 'retry'; readonly reason: string } // the batch may or may not be stored
  | { readonly kind: 'refused-batch'; readonly status: number; readonly reason: string }
  | { readonly kind: 'refused-sink'; readonly status: number; readonly reason: string };
```

The server sends to every sink of every plug-in in the server install.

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

## Constraints

- A fact is written in the same transaction as the rows it describes. A change that rolls back
  leaves no fact, and a change that commits leaves every one of its facts.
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
- The server never deletes a fact before every configured sink has stored it and every reporter's
  cursor has passed it.
- A later version of boxxy may add a fact type, and may add a field to an existing type. It never
  removes a field, never changes a field's type or meaning, and never reuses a type name for
  another meaning.
- A consumer ignores a fact type it does not know, and a field it does not know.
- The published schema of the record gives every fact type and every field a description of what
  it means, so an agent reading the record needs no other doc.
- A check in CI fails when a change removes or narrows a field of a fact type against the last
  released schema.

## Decisions

- **boxxy emits facts and stores no telemetry.** Consumers build the summaries, cost queries and
  traces.
- **The record's reader is an agent.** The owner's own reading is a poor measure, so boxxy keeps
  every raw fact and cuts a view, never a fact. A missing fact can't be recovered; an extra one
  costs the reader nothing.
- **An agent that reviews the record is ordinary work.** A deployment that wants one files it from
  a schedule source, runs an agent step that reads a consumer's store, and files an item for each
  finding with `items.file`. The record then measures the reviewer too.

## Designer's calls and assumptions

- **Order is the outbox sequence.** Two servers' clocks, or one clock that steps back, would
  reorder facts sorted by time. The option turned down is ordering by `at`.
- **A trace exporter maps an item to a trace, an attempt to a span, and `trigger` to a span
  link.** It builds each span when the attempt settles, since an open span cannot be exported.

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

- Each fact type, what it names, and what a consumer can join: [the facts](./facts.md).
- Summaries and views, such as cost to land an item, time per step, or a board of live items. A
  consumer builds them from the facts.
- Delivering a flow's reports: [reports and messages](./messages.md).
