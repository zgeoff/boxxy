# The facts

A fact says one thing that happened to an item, a run, an attempt or a deployment version, and the
[record](../design/boxxy/record.md) is the ordered stream of them that boxxy publishes. The record's
main reader is an agent that has only the record, so each fact type is a published zod schema that
describes every field, and the TypeScript type comes from the schema. The schemas live in the model
lib, `@boxxy/model`, beside the parts a fact names: a run, an attempt, what the attempt ran with,
how it settled, and what it spent. Every fact joins to the others on an id: the item's key, the
run's key or the attempt's `attemptId`.

The [record design](../design/boxxy/record.md) owns the envelope every fact carries, the order of
the stream and delivery to sinks. The [facts design](../design/boxxy/facts.md) owns what each fact
must hold, such as one `attempt.returned` or `attempt.settled` after every `attempt.claimed`, and
what a consumer can join.

## The schemas

Each fact type's schema is the one place its fields and their meanings live. Write a field's meaning
in its schema's description, and keep every field described, because the published schema is all
that an agent reading the record has. The TypeScript type of each fact is the schema's output, so a
field added to the schema reaches every caller's type with no second edit.

A consumer written against one version of the record keeps working on the next, by the rules for
changing a fact type that the [record design](../design/boxxy/record.md#constraints) owns. Two rules
for the schemas follow from them:

- Keep each schema as wide as the contract. A check that the contract doesn't state, such as a
  number format, refuses facts that an older consumer accepted. A rule that the contract states
  stays in the schema, such as a null value for every end of an attempt but `done`.
- Keep each object open. A schema that refuses a field it doesn't know breaks every consumer on an
  older version the first time a field is added, so the parse drops an unknown field.

A field that holds a value of any shape, such as an outcome's value, must be present, with null for
no value. A fact that leaves it out fails to parse, so a consumer can tell a missing field from an
empty one.

A map of text, such as the bag of text an attempt records when it starts, refuses the key
`__proto__`. zod drops that key from a parsed map with no error, so the parse fails rather than lose
the entry.

## The attempt number

An attempt carries two counts, and they differ on purpose. The number on the attempt, which people
see, counts every claim under the run's key, a returned one included, and never repeats or restarts.
The recipe's attempts count only the attempts that settled with no kept result since the last retry,
as the engine defines. So when an attempt ends through no fault of the work, such as a host that
went away, it keeps its number and spends none of the recipe's attempts, and the next claim under
the key takes the next number.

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
