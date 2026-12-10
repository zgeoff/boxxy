# Flow tests

Test a deployment's flows in its own repo, with no server. Build an item's history from fixtures, or
load one pulled from a real item, and `@boxxy/testing` runs the engine's own `evaluate` over it with
the deployment's real declarations. Nothing in the test stands in for the kit or the engine, so the
test runs the flow as the engine replays it.

```ts
import { buildHistory, evaluate, loadHistory } from '@boxxy/testing';

test('a review that asks for changes sends its findings to a second build', async () => {
  const history = buildHistory(buildFlow)
    .done('build', 'build/1', 'built', { head: 'a1b2c3' })
    .done('review', 'review/1', 'changes-requested', { findings: ['Name the retry limit.'] });

  const evaluation = await evaluate({ flow: buildFlow, item: bugItem, history });

  expect(evaluation.intents).toMatchObject([{ kind: 'start', key: 'build/2' }]);
});

test('the changed flow still merges a real item', async () => {
  const { item, history } = await loadHistory(buildFlow, 'fixtures/item-412.json');

  expect((await evaluate({ flow: buildFlow, item, history })).verdict).toStrictEqual({
    kind: 'end',
    reason: 'merged',
  });
});
```

A history builder holds a list of history entries and the keys with an attempt going. A handle is a
key of the flow's `steps`. Read [the engine](./engine.md) for `evaluate`, the history entries and
what an evaluation holds, and [the kit](./kit.md) for the flow and its steps.

`@boxxy/testing` is a deployed package, so it imports libs only: the kit, the engine and the model.
It publishes with them at one version. Read [How boxxy ships](./repo/release.md) for the release.

## History fixtures

Each call on a builder returns a new builder and leaves the old one as it was, so one fixture can
branch into several tests. The builder gives each entry the step and the recipe that the flow binds
to its handle, the next attempt number after the highest one under its key, and the next sequence
after the last entry.

`done` parses the value with the schema of the step's named outcome, and `message` parses it with
the flow's `receives` schema. A value that the schema refuses throws when the call runs. A schema
with an async refinement can't parse there, so `evaluate` parses that value and rejects when the
schema refuses it. Either way, the flow never sees a value it could not get from a real run.

A flow from `defineFlow` keeps the types of its steps and its `receives`, so the compiler refuses a
handle the flow lacks, an outcome its step lacks, a message it doesn't receive, and a value of the
wrong type. A flow typed as `AnyFlow` loses those types, so the builder also throws on an unknown
handle, outcome or message when the call runs.

`going` marks the key's current attempt, and the key stays going until `done` or `failed` settles an
attempt under it. A message's sender is `fixture`, and a filed item's end carries no value.

## The evaluation

`evaluate` takes the item's fields as the store holds them, after the item type parsed them at
filing, and parses them with the flow's `input` alone, so a test needs no item type. When the flow's
`input` refuses a field, the evaluation holds a `fields-refused` fault.

A builder records no returned attempts, so a fixture never uses up a key through its returns. The
package drains the flow's promises with `setImmediate`, which runs once the microtask queue is
empty, so a flow that awaits a deep chain of its own helpers still records every intent.

## Pulled histories

`loadHistory` reads a JSON file in the shape that the `history.pull` procedure of
[the contract](./contract.md) returns: the item, and its entries in sequence order. It resolves the
path against the working directory, and refuses a file whose entry lacks a field of its kind. An
entry may leave out its `value`, or an attempt its `input`, as JSON leaves out an undefined one.
Entries that a test adds to the loaded builder follow the file's own.
