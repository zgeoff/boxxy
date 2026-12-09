# The engine

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md)

The engine turns an item's history into what the item wants next. It runs the item's
[flow](./flows.md) with handles bound to the history, and the server stores what the flow asked
for, so that [the claim](./dispatch.md) reads a list of wanted runs and never runs a flow. The flow
runs in [the evaluator](./versions.md) of the item's version, never in the server's own process.

## Shape

```mermaid
flowchart LR
  cause[entry, edit, claim, version change] -->|"counts a change"| stored[(stored evaluation)]
  stored -->|"stale items"| refresh[refresh loop]
  refresh -->|"item, history, going effects"| evaluator
  evaluator -->|"intents, verdict, reads"| refresh
  refresh -->|"wanted runs, filings, cancels"| stored
  stored -->|"wanted runs"| claim[the claim]
```

## Contracts

### An evaluation

```ts
const evaluation = await evaluate({
  flow,
  itemType,
  item,
  history,
  going: [{ key: 'verify/1', effect: { kind: 'step', step: 'verify' } }],
  returned: { 'build/2': 1 },
  drain,
});
// → {
//     intents: [
//       { kind: 'start', key: 'build/2', step: 'build', recipe: 'build-bug-v1', state: 'wanted',
//         input: { plan: null, findings: [ … ] }, continues: 'build/1', fields: {} },
//     ],
//     verdict: { kind: 'waiting' },
//     reads: ['build/1', 'review/1', 'verify/1', 'build/2'],
//     awaits: [],
//     faults: [],
//   }
```

```ts
// engine lib (`@boxxy/engine`). Pure: it reads no store, clock or environment, and awaits nothing
// but the flow's own promises and the drain.
interface EvaluateInput {
  readonly flow: AnyFlow; // kit; the flow the item was routed to at filing
  readonly itemType: AnyItemType; // kit; its schema parses the item's stored fields first
  readonly item: ItemBase; // kit; `fields` as stored, which the flow's `input` then parses
  readonly history: readonly HistoryEntry[]; // oldest first
  // each key with an attempt that has not settled, and each key of a filed item that is open, with
  // the effect that holds the key, so the replay check sees a claim before its history entry
  readonly going: readonly {
    readonly key: string;
    readonly effect: { readonly kind: 'step'; readonly step: string } | { readonly kind: 'file'; readonly itemType: string };
  }[];
  // each key's count of `attempt.returned` facts since its latest `retry` entry, which the refresh
  // loop fills the way it fills `going`; a key with no returns is left out
  readonly returned: Readonly<Record<string, number>>;
  // runs every queued microtask and every microtask those queue; the evaluator passes it in
  readonly drain: () => Promise<void> | void;
}
// The engine takes each handle's recipe from the flow's `recipes`, and the handle's step from that
// recipe, so a step a deployment extended is the one it parses with.

declare function evaluate(input: EvaluateInput): Promise<Evaluation>;

interface Evaluation {
  // one per key the flow started that holds no kept result and no cancel, then each cancel,
  // filing and report, in the order the flow asked
  readonly intents: readonly Intent[];
  readonly verdict: EvaluationVerdict;
  // every key the flow started, peeked at, cancelled, filed or reported under, whether or not the
  // history holds it
  readonly reads: readonly string[];
  // the name of each message the flow awaits and the history doesn't yet hold
  readonly awaits: readonly string[];
  readonly faults: readonly FlowFault[];
}

type Intent =
  | {
      readonly kind: 'start';
      readonly key: string;
      readonly step: string; // the step's name
      readonly recipe: string; // the recipe's name
      readonly state: 'wanted' | 'going' | 'used-up'; // only `wanted` gets a wanted run
      readonly input: unknown; // parsed by the step's input schema
      readonly continues: string | null;
      readonly fields: Readonly<Record<string, string>>;
    }
  | { readonly kind: 'cancel'; readonly key: string } // only for a key with no cancel entry yet
  | { readonly kind: 'file'; readonly key: string; readonly filing: Filing } // kit
  // only for a key with no report entry yet; `value` parsed by the report's schema
  | { readonly kind: 'report'; readonly key: string; readonly report: string; readonly value: unknown };

type EvaluationVerdict =
  | { readonly kind: 'waiting' }
  // `key`: the run a person's retry reopens, when the hold comes from a used-up key
  | { readonly kind: 'hold'; readonly reason: string; readonly key: string | null }
  | { readonly kind: 'end'; readonly reason: string; readonly value?: unknown };

type FlowFault =
  | { readonly kind: 'threw'; readonly message: string }
  | { readonly kind: 'timed-out'; readonly limitMs: number } // set by the server, never by `evaluate`
  | { readonly kind: 'foreign-await' } // pending after the drain with no handle or message pending
  // `held` and `asked`: the effect the key already names and the one the flow asked for, each
  // `step <name>`, `filing` or `report <name>`
  | { readonly kind: 'key-reused'; readonly key: string; readonly held: string; readonly asked: string }
  | { readonly kind: 'input-refused'; readonly key: string; readonly step: string; readonly issues: readonly string[] }
  | { readonly kind: 'report-refused'; readonly key: string; readonly report: string; readonly issues: readonly string[] }
  | { readonly kind: 'fields-refused'; readonly issues: readonly string[] } // the item's fields
  | { readonly kind: 'continues-unknown'; readonly key: string; readonly continues: string }
  | { readonly kind: 'cannot-continue'; readonly key: string; readonly recipe: string } // its worker can't
  // the two below are set by the refresh loop, which knows the version's item types
  | { readonly kind: 'unknown-item-type'; readonly key: string; readonly filedType: string }
  | { readonly kind: 'filing-refused'; readonly key: string; readonly issues: readonly string[] } // its fields
  // from the explorer alone: every run settled, and the flow neither ended, held nor asked for more
  | { readonly kind: 'stuck'; readonly path: readonly string[] };
```

`evaluate` is built for step handles, racing, cancelling and verdicts: read
[the engine](../../architecture/engine.md) and the engine lib's code. Its `file` and `report`
intents, `awaits`, and the `report-refused` fault are still unbuilt.

### Routing

```ts
// engine lib. Pure, like `evaluate`, and run in the same evaluator.
const routed = route({ itemType: bug, item });
// → { ok: true, value: { flow: 'build' } }
//   or { ok: false, failure: { kind: 'fields-refused', issues: ['fields.repo: Required'] } }
declare function route(input: { itemType: AnyItemType; item: ItemBase }): Result<{ flow: string }, FlowFault>;
```

- The server routes an item once, when it files it, whether a person, a source or a flow files it.
  The filing stores the flow's name on the item and on its `item.filed` fact, and no later
  evaluation routes it again. A changed route applies only to items filed after the change.
- Routing calls the item type's `route`, or takes its constant `flow`, then parses the item's fields
  with that flow's `input`. A refusal files nothing: the API answers `fields_refused`, a flow's
  filing is a `filing-refused` fault, and a source logs the filing it dropped.
- A route that throws or passes the evaluator's time limit files nothing, the same way.

### The history

```ts
// model lib. `sequence` counts the entries of one item, from 1, and `first` reads it. The store
// keeps each entry beside the record sequence of the fact written with it, which `run.wanted`
// gives in `reads`.
type HistoryEntry =
  | {
      readonly kind: 'attempt'; // one per settled attempt
      readonly sequence: number;
      readonly key: string;
      readonly step: string;
      readonly recipe: string;
      readonly version: string; // the hash of the version the attempt was claimed under
      readonly attemptId: string; // dispatch's id, unique for ever
      readonly attempt: number; // the display number, as the record defines it
      readonly input: unknown; // the input this attempt ran with
      readonly settled: Settled; // the record
      // for `done`: the value as that version's outcome schema parsed it; no later version parses it
      readonly value: unknown;
    }
  // A flow, a person or the item's end cancelled the key, whether or not an attempt was going.
  // `step` binds the key to its step even when no attempt ever ran under it.
  | { readonly kind: 'cancel'; readonly sequence: number; readonly key: string; readonly step: string }
  // an item filed under `key` has ended; the handle for `key` resolves with the reason and value
  | {
      readonly kind: 'filed-item-ended';
      readonly sequence: number;
      readonly key: string;
      readonly reason: string;
      readonly value: unknown | null;
    }
  // a person reopens a key: it gets a fresh budget of attempts, and a kept result or a cancel
  // under it is set aside
  | { readonly kind: 'retry'; readonly sequence: number; readonly key: string }
  // the flow sent a report under `key`; `report` names it in the flow, and the record holds the value
  | { readonly kind: 'report'; readonly sequence: number; readonly key: string; readonly report: string }
  // a caller sent the item a message; `next(name)` reads these in order
  | { readonly kind: 'message'; readonly sequence: number; readonly name: string; readonly value: unknown; readonly by: string }
  // a person closes the item, whatever its flow says
  | { readonly kind: 'close'; readonly sequence: number; readonly reason: string };
```

`Settled` is in [the facts](../../architecture/facts.md).

### What is stored per item

```text
item_evaluations                 one row per open item
  item              text  key
  changes           int   counts every cause, from 1 at filing
  evaluated_changes int   the value of `changes` that the stored evaluation was computed at; the
                          item is stale while the two differ, and the claim skips a stale item
  version           text  the hash of the version the row was evaluated under
  flow              text  the flow's name
  trigger           int   the record sequence of the fact that caused the evaluation
  verdict           json  EvaluationVerdict
  reads             json  string[]
  awaits            json  string[]: the messages the flow waits on
  filings           json  the keys this item filed under
  faults            json  FlowFault[]

wanted_runs                      one row per start intent whose state is `wanted`
  item          text
  key           text  unique with item
  step          text
  recipe        text
  input         json
  continues     text  null when the run starts fresh
  fields        json  the run's field bag, as dispatch defines it
  attempt       int   the number the next attempt takes
  wanted_at     int   when the key was first wanted since its latest retry
  pool          text  the first pool whose `takes` matches the bag; null when none does
  sort_key      json  that pool's `order` for the run, the claim's index within the pool
```

### The explorer

The explorer is not in the first version. It runs in `boxxy check --explore` and in tests, and never
when the server loads a version.

```ts
const explored = await explore({ flow, itemType, item, drain, budget: 10_000 });
// → { paths: [{ runs: ['build/1=built', 'review/1=passed', 'merge/1=merged'],
//               verdict: { kind: 'end', reason: 'merged' } }, … ],
//     faults: [], unbuilt: [], stoppedAtBudget: false }
```

```ts
// engine lib
interface ExploreInput extends Omit<EvaluateInput, 'history' | 'going' | 'returned'> {
  readonly budget: number; // the most evaluations in one exploration
}

interface Exploration {
  readonly paths: readonly ExploredPath[];
  readonly faults: readonly FlowFault[];
  // outcomes with no example on the step and a schema the explorer can't build a value for
  readonly unbuilt: readonly { readonly step: string; readonly outcome: string }[];
  readonly stoppedAtBudget: boolean; // true: `paths` is not every path
}

interface ExploredPath {
  readonly runs: readonly string[]; // `key=outcome`, `key=failed` or `key=cancelled`, in settle order
  readonly verdict: EvaluationVerdict;
}
```

## Constraints

**Evaluation**

- `evaluate` with the same input returns the same evaluation.
- The engine calls the flow's `run` once per evaluation, then drains the microtask queue in full,
  with a drain the evaluator passes in. It collects every intent recorded by then, whether or not
  the flow awaited it. A drain of a fixed count of ticks misses a deep chain of async helpers.
- Handles are plain promises. When the flow is still pending after the drain with no handle pending
  and no message awaited, it awaits a promise the engine doesn't own: a `foreign-await` fault.
- A handle resolves with the newest `done` entry under its key that no later `retry` entry set
  aside. An entry that settled any other way, or whose outcome is in the recipe's `again`, gives the
  handle no result.
- A handle's `state()` is `done` with a kept result, else `cancelled` with a `cancel` entry that no
  retry set aside, else `going` with its key in `going`, else `used-up`, else `none`.
- A key belongs to one effect for the life of the item: one step, one filing or one report. On
  every evaluation, the engine checks each effect the flow asks for against what the history,
  `going` and the same evaluation hold under its key. A start under a key whose `going` effect, or
  whose `attempt`, `cancel` or `report` entry, names another effect, two effects under one key in one
  evaluation, and a report under a key whose entry names another report are each a `key-reused`
  fault.
- A report under a key the history holds a `report` entry for sends nothing.
- The nth call of `messages.next(name)` in one evaluation resolves with the value and the sender of
  the nth `message` entry of that name, and stays pending while the history holds fewer. Each name pending
  at the end of the evaluation goes in `awaits`.
- The handle of a filed item resolves with the reason and value of the `filed-item-ended` entry
  under its key.
  Its `state()` is `done` with that entry, else `going`.
- When the history holds a `close` entry, the verdict is `end` with the entry's reason, and the
  engine doesn't call the flow.
- When the flow returns nothing, or is still pending after the drain, the verdict is `waiting`.
- When the verdict is `waiting` and nothing the flow started can still settle, the verdict becomes
  `hold`. With a used-up key, the reason is `attempts used up` and the key is the first used-up key
  in intent order. With none, the reason is `nothing to wait for` and the key is null. Something can
  still settle while a start is `wanted` or `going`, a filed item is open, or the flow awaits a
  message.
- An evaluation with a fault has the verdict `hold`, with the reason `flow fault`, and no intents.
- A verdict of `hold` from the flow keeps the runs the flow started wanted.
- An item whose item type the version lacks holds with the reason `item type removed`, and one
  whose routed flow the version lacks holds with the reason `flow removed`.

**Attempts and cancels**

- A key is used up when the attempts under it that settled with no kept result, counted since its
  latest `retry` entry, number the recipe's `attempts`. A returned attempt writes no entry and
  counts for nothing here.
- A key is also used up when its `attempt.returned` facts since its latest `retry` entry number the
  recipe's `returnedMax`. Its item holds with the reason `returns used up`. See [the
  facts](../../architecture/facts.md#the-attempt-number) for the display number and how it differs
  from this budget.
- A new attempt takes the input of the newest evaluation, and its entry records that input.
- A run with a kept result keeps it when a later evaluation computes a different input for its key.
- A cancel writes a `cancel` entry for the key in the transaction that stores the evaluation,
  whether or not an attempt is going. A flow never starts a cancelled key again: its start gets no
  wanted run. A person's `retry` entry under the key reopens it.
- `cancel()` on the handle of a filed item changes nothing.

**Filings**

- A `file` intent files its item once per key. Under a key the store already holds, it files
  nothing, and the handle follows the item that holds the key.
- When an item ends, the transaction that ends it writes a `filed-item-ended` entry into each open
  item whose stored `filings` hold its key. A filing that binds to an item that has already ended
  gets the entry in the transaction that stores the evaluation.
- Before the refresh loop files anything, it checks each `file` intent: the version has the item
  type, the type's schema accepts the fields, and the item routes to a flow that accepts them. A
  filing that fails any of these is an
  `unknown-item-type` or a `filing-refused` fault on the filing item, which holds with `flow fault`
  and files nothing.
- A filed item is stored stale and evaluated by the refresh loop. No evaluation runs inside another.
- An item whose own fields its item type's schema, or its flow's `input`, refuses, such as after an
  edit, holds with a `fields-refused` fault.

**The stored evaluation**

- Each of these causes adds 1 to the item's `changes`, in the transaction that wrote the cause: the
  filing of the item; a history entry whose key is in the stored reads, the refresh loop's own
  `cancel` and `report` entries included; a `message` entry; a `close` entry; an edit of the
  item; a claim or a settle under one of its keys, since each changes `going`; a filed item's end;
  and, for an item on `live`, a change of the live version.
- The refresh loop reads a stale item's `changes` with its other inputs, and evaluates it in the
  evaluator, outside any store transaction. It then writes the evaluation, the wanted runs, the
  filings, the cancel entries and the report entries in one transaction, and sets
  `evaluated_changes` to the value it read. An entry that transaction writes adds 1 to `changes`, so
  the item stays stale and the loop evaluates it again over its own entries. The loop repeats while
  an evaluation writes any entry; a key with a `cancel` or `report` entry writes none again, so each
  repeat writes only effects that the last entries newly unlocked.
- When `changes` moved while the evaluator ran, the loop writes nothing and evaluates the item
  again.
- The claim skips every wanted run of a stale item, and never calls the evaluator.
- The refresh loop computes each wanted run's `pool` and `sort_key` in the evaluator of the live
  version, beside the item's evaluation, and writes them with the wanted row. An edit of the item
  and a change of the live version each make the item stale, so its keys are computed again.
- A wanted row is written per `(item, key)`. It takes the newest evaluation's input, recipe,
  `continues` and fields, and is removed when its key leaves the `wanted` starts.
- An item whose verdict is `end` has no wanted runs, and each of its keys with an attempt going gets
  a `cancel` entry.

**The explorer**

- For each run the flow starts, the explorer feeds every outcome of its step, and `failed` until the
  key is used up. For runs going at once, it feeds each order in which they can settle.
- For a `cancel` intent, the explorer settles the run as `cancelled`. For a filed item, it tries one
  end reason, `ended`. For a message the flow awaits, it feeds each value it can build from the
  message's schema, the same way it builds an outcome's value. A report settles nothing.
- The explorer drives the flow the way the engine does: it runs the flow until nothing can settle,
  feeds one result for one pending run or message, and runs the flow again from the top.
- The explorer takes an outcome's value from the step's `examples` when the step gives one, and
  otherwise builds the smallest value the outcome's schema accepts. It skips an outcome it can't
  build a value for, and lists it in `unbuilt`.
- The explorer feeds one message name at most 3 times on one path, and lists each capped path. A
  flow that loops over stale answers otherwise has no end of paths.
- The explorer stops at `budget` evaluations, and sets `stoppedAtBudget`.

## Decisions

- **A flow is evaluated again from stored history.** A run is matched by its key, so a flow whose
  code changed still reads an old item's results.
- **The server stores what each item wants,** so the claim's cost doesn't grow with the count of
  open items.

## Designer's calls and assumptions

- **An evaluation runs outside the store's transaction, and a change count covers the gap.** The
  store's write lock is then never held while deployment code runs. The option turned down is to
  evaluate in the transaction that wrote the cause.
- **A key binds to its effect when its first attempt is claimed,** or when its first history entry
  is written, whichever comes first. The claim records the step on the attempt, so a live change
  that reuses a claimed key for another step faults before the attempt settles. A wanted run that
  leaves the evaluation before any claim binds nothing, since nothing ran, and a later effect under
  its key loses nothing. The option turned down is storing each intent's effect per key.
- **A flow reads the history by key alone.** It has no way to list the history or count entries, so
  every dependency of an evaluation is a key the flow named. The option turned down is a count over
  a key prefix, which would refresh an item on every run under the prefix.
- **A fault holds the item and never stops the server.** One bad flow in a draft then costs one
  item. The option turned down is removing the whole version at its first fault.
- **A run with a kept result keeps it when its input changes.** A strict check would hold every item
  a person edits until someone retries the key. The option turned down is a fault on a changed
  input.
- **A bare promise awaited beside a pending handle goes unseen.** The flow waits on the handle, and
  holds with `nothing to wait for` once the handle settles. Exact tracking of every awaited promise
  needs a `then` override, which the repo's lint refuses.
- **The evaluation rules rest on the
  [flow evaluation spike](https://github.com/zgeoff/boxxy/tree/spike/flow-evaluation/docs/spikes/flow-evaluation),**
  which ran both example flows, every waiting case and the explorer against a minimal engine.
- **A person's retry adds a budget and never restarts the attempt number.** One attempt number then
  names one attempt for the life of the key.
- **The first version starts from an empty store.** The tables of the system this design replaces
  are not kept or migrated.
- **The explorer builds a value from the schema when a step gives no example.** A flow that
  branches on a value inside an outcome is covered only as far as the examples reach, and the
  exploration says which values were built. The option turned down is a required example for every
  outcome.

## Accepted risks

- **A new live commit marks every item on `live` stale at once.** It reaches the owner as a pause in
  claims while the loop works through them. The runner's status shows the count of stale items, and
  the pause ends by itself.
- **A run that a changed flow no longer starts runs to its end, and no flow reads it.** It reaches
  the owner as cost with no use. The plan lists each such run before the commit merges, and the
  owner cancels it by hand.

## Builder decides

- The names of internal functions and files.
- How handles are bound to the history.
- The column types and indexes of the two tables, and how `wanted_at` survives a claim.
- How the explorer prunes paths that reach the same history.

## Out of scope

- The claim, seats, attempts in flight and stops, and the store's other tables:
  [dispatch](./dispatch.md).
- Sending a message, and delivering a report: [reports and messages](./messages.md).
- Building, storing and loading a version, and the evaluator process: [versions](./versions.md).
- Putting a draft, the plan and the try: [developing a deployment](./dev-loop.md).
- The flow's own contract, its handles and its verdicts: [flows](./flows.md).
- The facts written beside each entry: [the facts](./facts.md).
- A view of the system, such as a diagram drawn from an exploration or a board of live items. The
  paths and each item's history are data the contract serves, so a viewer is one more consumer.
