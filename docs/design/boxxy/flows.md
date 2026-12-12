# Flows

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md)

Write the order of an item's work as a flow: one TypeScript function in the deployment that starts
steps and awaits their outcomes. The engine runs the function from the top at every evaluation, and
each handle resolves from the item's history, so a flow reads like straight-line code and still runs
steps at once, races them, cancels them and files other items. The author never sees the replay:
the engine owns every promise a handle returns, and the evaluator is the sandbox. [The
kit](./kit.md) declares the steps a flow starts, [reports and messages](./messages.md) covers what a
flow sends out and receives, and [the engine](./engine.md) evaluates it.

## Shape

```mermaid
flowchart LR
  history[(item history)] -->|"results by key"| handles
  handles --> flow[the flow's run function]
  flow -->|"start, cancel, file, report"| intents
  flow -->|"hold, end or waiting"| verdict
  intents --> engine
  verdict --> engine
```

## Contracts

### A flow

A flow is one function, and the engine runs it from the top at every evaluation. `start` records
that the flow wants a run under a key, and returns a handle at once. When the item's history holds a
result under that key, the handle resolves with it. With none, the handle stays pending, and the
evaluation ends there with the runs the flow asked for. A flow is deterministic, and a key means the
same run in every version of the flow. A renamed key leaves its old result unread, and the flow asks
for the run again.

The examples use two invented steps, `draft` and `check`, which [the kit](./kit.md#a-step) declares.

A flow declares its own `input`, the schema of the fields it reads, and picks a recipe for each of
its steps and a reporter for each of its [reports](./messages.md). An
[item type](./kit.md#an-item-type-and-a-source) routes its items to a flow whose input its fields
satisfy.

```ts
// the deployment
export const writeFlow = defineFlow({
  name: 'write',
  input: z.object({ brief: z.string() }),
  steps: { draft, check },
  recipes: { draft: draftV1, check: checkV1 },

  async run(item, { draft, check }) {
    let findings: string[] = [];

    // three send-backs, then the item holds
    for (let round = 1; round <= 4; round += 1) {
      const drafted = await draft.start(
        `draft/${round}`,
        { brief: item.fields.brief, findings },
        { continues: round > 1 ? `draft/${round - 1}` : null },
      );
      if (drafted.outcome !== 'drafted') return hold(drafted.outcome);

      const checked = await check.start(`check/${round}`, { text: drafted.value.text });
      if (checked.outcome === 'passed') return end('written');

      findings = checked.value.findings;
    }

    return hold('rounds used up');
  },
});
```

### Handles

A handle separates starting a run from waiting on it. The flow above waits on each run in turn.
With the same handles, a flow runs steps at once, races them, cancels one, starts one and never
waits, and files another item:

```ts
const [a, b] = [draft.start('draft/a', inputA), draft.start('draft/b', inputB)];
const both = await Promise.all([a, b]); // two runs at once

const winner = await first([a, b]); // → { index: 0, result: { outcome: 'drafted', value: { … } } }
(winner.index === 0 ? b : a).cancel();

void check.start('check/early', { text }); // started and never awaited

// files an item of type `idea`; ignored, it is a hand-off, and awaited, it is a sub-flow
const ended = await items.file('idea', `${item.key}/part-1`, { title, fields: {} });
// → { reason: 'written' }
```

A flow can also read its history without waiting, through `get()` and `state()`, and branch on
what it finds.

```ts
// @boxxy/kit
declare function defineFlow<Input extends z.ZodObject, Steps extends Readonly<Record<string, AnyStep>>>(
  flow: FlowDeclaration<Input, Steps>,
): Flow<z.output<Input>>;

interface FlowDeclaration<Input extends z.ZodObject, Steps extends Readonly<Record<string, AnyStep>>> {
  readonly name: string;
  readonly input: Input; // the fields the flow reads; it parses the item's fields at routing
  readonly steps: Steps; // the key of each entry is the step's handle name
  readonly recipes: { readonly [K in keyof Steps]: Recipe<Steps[K], AnyWorker> };
  // boxxy's own facts about the flow's items, by fact type, to the reporters that follow them
  readonly facts?: Readonly<Partial<Record<'item.held' | 'item.ended', readonly ReporterBinding[]>>>;

  // Pure: no I/O, no clock, no random number. A return of nothing means the item waits on the
  // runs and items the flow started, and holds when none of them can still settle.
  readonly run: (
    item: FlowItem<z.output<Input>>,
    steps: { readonly [K in keyof Steps]: StepHandle<Steps[K]> },
    tools: FlowTools,
  ) => Promise<Verdict | void> | Verdict | void;
}

// `in`: a flow that needs fewer fields can stand where one that needs more is asked for, so a route
// may return any flow whose input the item type's fields satisfy
interface Flow<in Fields> { /* the declaration, as data */ }

interface FlowItem<Fields> {
  readonly key: string;
  readonly type: string; // the item type's name
  readonly title: string;
  readonly body: string;
  readonly fields: Fields; // parsed by the flow's input; fields it doesn't declare are dropped
}

// an item as the store holds it, with the fields its item type's schema parsed at filing
type ItemBase = FlowItem<object>;

interface StepHandle<S extends AnyStep> {
  start(key: string, input: z.input<S['input']>, options?: StartOptions): Run<StepResult<S>>;
}

interface StartOptions {
  // the key of an earlier run of the same step whose session this run picks up
  readonly continues?: string | null;
  // added to the field bag that limits and pools match on
  readonly fields?: Readonly<Record<string, string>>;
}

// A run or a filed item, as a flow holds it. Awaiting it never rejects: it resolves with the
// result, or stays pending for the rest of the evaluation.
interface Run<Result> extends PromiseLike<Result> {
  readonly key: string;
  get(): Result | undefined; // the result, or undefined when the history holds none
  // none: no kept result and no attempt going, with attempts left. going: an attempt is claimed,
  // or the filed item is open.
  // used-up: its attempts or its returns are spent. A filed item is never `used-up`.
  state(): 'none' | 'going' | 'done' | 'used-up' | 'cancelled';
  // For a run, records a cancel. For a filed item, changes nothing: the item is its own work.
  cancel(): void;
}

// `type` is an item type's name: a flow in a plug-in cannot import the deployment's item types.
// The built kit's tools also send reports and read messages, which the reports and messages doc
// designs.
interface FlowTools {
  readonly items: {
    file(type: string, key: string, filing: Omit<Filing, 'key' | 'type'>): Run<ItemEnd>;
  };
}

type Verdict =
  | { readonly kind: 'hold'; readonly reason: string }
  | { readonly kind: 'end'; readonly reason: string; readonly value?: unknown };
declare function hold(reason: string): Verdict;
// `value`, such as a pull request and a note, reaches the `item.ended` fact and the flow that
// filed the item, which reads it from the filing's result
declare function end(reason: string, value?: unknown): Verdict;
// what a filed item's handle resolves with
type ItemEnd = { readonly reason: string; readonly value: unknown | null };

// resolves with the member whose result landed first in the item's history
declare function first<Result>(
  runs: readonly Run<Result>[],
): Promise<{ readonly index: number; readonly result: Result }>;
```

The kit's declarations of a flow, its handles and its tools are built, with `hold`, `end` and
`first`: read [the kit](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/kit.md#flows) and the kit's code, which also holds
`StepResult` and `Filing`. [The engine](../../architecture/work/flow-replay.md#flow-replay) runs the handles and the
tools: steps, racing, cancelling, filings, reports and messages.

## Constraints

- A flow that reads a field a step's outcome lacks, or passes an input the step refuses, fails the
  type check.
- A flow has no way to reach a step outside its `steps`.
- A flow's `run` gets the item's fields as its `input` parsed them, never the item type's own.
- A key belongs to one effect for the life of an item: one step, one filing or one report. On every
  evaluation, an effect asked for under a key that the history, or the same evaluation, holds for
  another effect is a fault, and the item holds.
- `start` under a key the history holds a result for starts nothing, and its handle resolves with
  that result. A second `start` of a key in one evaluation returns the first handle.
- `cancel` of a run that has a result changes nothing. A flow's `start` of a cancelled key starts
  nothing. Only a person's retry of the key reopens it, as [the engine](./engine.md) defines.
- When an item ends, each of its runs still going is cancelled. An item it filed carries on.
- A filing under a key the store holds files nothing, and its handle binds to the item that holds
  the key.
- An awaited filed item resolves when that item ends, with its end reason. It stays pending while
  that item holds.

## Decisions

- **A flow asks for a set of things, each against a key.** It can run steps in sequence, in
  parallel, start one and wait later, never wait, race two, cancel one, file another item, send a
  report and await a message. A later need is one more thing a flow can ask for.
- **A flow is a plain async function,** written with `await build.start(...)`. The engine owns
  every promise a handle returns and runs the flow until nothing more can settle, as Temporal's
  TypeScript workflows run. A generator form would show the replay to every author, and is the
  fallback only when the engine can't tell a waiting flow from a working one.
- **A run belongs to its item,** and work meant to outlive an item is filed as its own item, with
  its own history and its own cost.
- **A flow never cancels a run implicitly.** A run that a changed flow no longer starts runs to its
  end. Only the item's end, and a draft's expiry for an item on it, cancel what is still going.

## Designer's calls and assumptions

- **One function shape serves both ways of writing a flow.** An author awaits handles to write top
  to bottom, or reads `get()` and `state()` to write a function of the history. The option turned
  down is a second `define*` function for the second way, which would be a second contract to keep
  in step.
- **A flow files an item by the item type's name,** which can come from a step's output. So an
  unknown item type, refused fields and a `continues` on a worker that can't continue are faults at
  evaluation, which [the engine](./engine.md) defines. The option turned down is importing item
  types, which a flow in a plug-in can't do.
- **`first` reads the order results landed in the history.** `Promise.race` over two handles that
  both hold results would pick by position in the array.
- **The handle is a real promise with the methods added.** An object with its own `then` method
  fails the repo's lint, and the repo adds no exception to a lint rule.

## Builder decides

- The names of internal functions and files.
- How a handle's promise and its methods are put together, provided `await` and the methods behave
  as the contract says.

## Out of scope

- Declaring steps, recipes, item types and the deployment: [the kit](./kit.md).
- Reports, messages and reporters: [reports and messages](./messages.md).
- How the engine evaluates a flow, stores what it asked for and explores its paths:
  [the engine](./engine.md).
- How a wanted run gets a seat and a worker: [dispatch](./dispatch.md).
