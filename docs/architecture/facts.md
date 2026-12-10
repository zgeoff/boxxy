# The facts

A fact says one thing that happened to an item, a run, an attempt or a deployment version, and the
[record](../design/boxxy/record.md) is the ordered stream of them that boxxy publishes. The record's
main reader is an agent that has only the record, so each fact type is a published zod schema that
describes every field, and the TypeScript type comes from the schema. The schemas live in the model
lib, `@boxxy/model`, beside the parts a fact names: a run, an attempt, what the attempt ran with,
how it settled, and what it spent. Every fact joins to the others on an id: the item's key, the
run's key or the attempt's `attemptId`.

Read the [record design](../design/boxxy/record.md) for the order of the stream and delivery to
sinks, and [dispatch](./dispatch.md#the-outbox) for the outbox and the sender that build them. Read
the [facts design](../design/boxxy/facts.md) for what each fact must hold, such as one
`attempt.returned` or `attempt.settled` after every `attempt.claimed`, and what a consumer can join.

## The schemas

Each fact type's schema, in [`fact-schema.ts`](../../libs/model/src/fact-schema.ts), holds its
fields and their meanings. Write a field's meaning in its schema's description, and describe every
field, because the published schema is all that an agent reading the record has. The TypeScript type
of each fact is the schema's output, so a field added to the schema reaches every caller's type with
no second edit.

A consumer written against one version of the record keeps working on the next, by the rules for
changing a fact type that the [record design](../design/boxxy/record.md#constraints) owns. To keep
to those rules, write each schema this way:

- Keep each schema as wide as the contract. A check that the contract doesn't state, such as a
  number format, refuses facts that an older consumer accepted. A rule that the contract states
  stays in the schema, such as a null value for every end of an attempt but `done`.
- Keep each object open, so the parse drops a field it doesn't know. A schema that refuses an
  unknown field breaks every consumer on an older version the first time a field is added.

A field that holds a value of any shape, such as an outcome's value, must be present, with null for
no value. A fact that leaves it out fails to parse, so a consumer can tell a missing field from an
empty one.

## The envelope

Every fact carries the envelope in
[`build-envelope-schema.ts`](../../libs/model/src/build-envelope-schema.ts): its `sequence`, its
type, its item, the time the server wrote it, the version it was decided under, and whether it is
about a try. The outbox fills in `sequence` and the time when it writes the fact, so leave both out
when you write a fact. Order facts by `sequence` alone, because a clock that steps back reorders
facts sorted by time.

## The attempt number

An attempt carries two counts, and they differ on purpose. The number on the attempt, which people
see, counts every claim under the run's key, a returned one included, and never repeats or restarts.
The recipe's attempts count only the attempts that settled with no kept result since the last retry,
as the engine defines. When an attempt ends through no fault of the work, such as a host that went
away, it keeps its number and spends none of the recipe's attempts, and the next claim under the key
takes the next number.

## Usage

An attempt's usage is either `reported`, with one entry per model the attempt called, or
`unavailable`, when the worker couldn't read this attempt's calls or couldn't tell them from an
earlier attempt's. The two differ on purpose: an empty list means the attempt called no model, so a
consumer adds it to a total, and `unavailable` means nobody knows, so a consumer leaves it out. The
token counts follow OpenTelemetry's model usage conventions, and the input count includes the cache
read and cache write counts.

The cost carries its basis: `charged` when the host reports what the provider billed, and
`list-price` when the host priced the tokens from a catalog, such as for a subscription. The
[facts design](../design/boxxy/facts.md#constraints) owns what a worker must report in each case.
