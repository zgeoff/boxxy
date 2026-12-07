# The engine

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md)

The engine turns an item's history into what the item wants next. It calls the item's
[flow](./kit.md#a-flow) with handles bound to the history, and stores what the flow asked for, so
that [the claim](./dispatch.md) reads a list of wanted runs and never runs a flow. It also loads
each version of a deployment, and explores every path a flow can take.

## Shape

```mermaid
flowchart LR
  commit[deployment commit] -->|"build, load"| version
  entry[history entry] -->|"key in the reads"| evaluate
  version -->|"flow"| evaluate
  evaluate -->|"intents, verdict, reads"| stored[(stored result)]
  stored -->|"wanted runs"| claim[the claim]
  stored -->|"filings, cancels"| store[(store)]
  version -->|"flow"| explorer
```

## Contracts

### An evaluation

```ts
const evaluation = evaluate({ flow, item, history, recipes });
// → {
//     intents: [
//       { kind: 'start', key: 'build/2', step: 'build', input: { plan: null, findings: [ … ] },
//         continues: 'build/1', fields: {} },
//     ],
//     verdict: { kind: 'waiting' },
//     reads: ['build/1', 'review/1', 'verify/1', 'build/2'],
//     faults: [],
//   }
```

```ts
// engine module. Pure: it reads no store, clock or environment.
interface EvaluateInput {
  readonly flow: AnyFlow; // kit
  readonly item: Item<z.ZodObject>; // kit
  readonly history: readonly HistoryEntry[]; // oldest first
  readonly recipes: Readonly<Record<string, AnyRecipe>>; // the item's kind: step name to recipe
}

interface Evaluation {
  // every start, cancel and filing the flow asked for, in the order it asked
  readonly intents: readonly Intent[];
  readonly verdict: EvaluationVerdict;

  // every key the flow started, peeked at or cancelled, whether or not the history holds it
  readonly reads: readonly string[];
  readonly faults: readonly FlowFault[];
}

type Intent =
  | {
      readonly kind: 'start';
      readonly key: string;
      readonly step: string;
      readonly input: unknown; // parsed by the step's input schema
      readonly continues: string | null;
      readonly fields: Readonly<Record<string, string>>;
    }
  | { readonly kind: 'cancel'; readonly key: string }
  | { readonly kind: 'file'; readonly key: string; readonly filing: Filing }; // kit

type EvaluationVerdict =
  | { readonly kind: 'waiting' }
  // `key`: the run a person's retry reopens, when the hold comes from a used-up key
  | { readonly kind: 'hold'; readonly reason: string; readonly key: string | null }
  | { readonly kind: 'end'; readonly reason: string };

type FlowFault =
  | { readonly kind: 'threw'; readonly message: string }
  | { readonly kind: 'timed-out'; readonly limitMs: number }
  | { readonly kind: 'key-for-two-steps'; readonly key: string; readonly steps: readonly [string, string] }
  | { readonly kind: 'input-refused'; readonly key: string; readonly step: string; readonly issues: readonly string[] }
  | { readonly kind: 'continues-unknown'; readonly key: string; readonly continues: string }
  // from the explorer alone: every run settled, and the flow neither ended, held nor asked for more
  | { readonly kind: 'stuck'; readonly path: readonly string[] };
```

### The history

```ts
// model lib. One entry per settled attempt, and one per action a person took on the item.
type HistoryEntry =
  | {
      readonly kind: 'attempt';
      readonly sequence: number; // the order entries landed in the item; `first` reads it
      readonly key: string;
      readonly step: string;
      readonly recipe: string;
      readonly version: string; // the deployment version the attempt ran under
      readonly attempt: number; // 1 for the first attempt since the key's latest retry
      readonly input: unknown; // the input this attempt ran with
      readonly settled: Settled;
    }
  // an item this item filed has ended; the handle for `key` resolves with the reason
  | { readonly kind: 'filed-item-ended'; readonly sequence: number; readonly key: string; readonly reason: string }
  // a person reopens a key: its attempt count restarts, and a kept result under it is set aside
  | { readonly kind: 'retry'; readonly sequence: number; readonly key: string }
  // a person answers a question a worker asked; no flow reads it
  | { readonly kind: 'answer'; readonly sequence: number; readonly key: string; readonly answer: string }
  // a person closes the item, whatever its flow says
  | { readonly kind: 'close'; readonly sequence: number; readonly reason: string };

type Settled =
  | { readonly kind: 'done'; readonly outcome: string; readonly value: unknown } // parsed by the outcome's schema
  | { readonly kind: 'failed'; readonly reason: string }
  | { readonly kind: 'lost' }
  | { readonly kind: 'timed-out' }
  | { readonly kind: 'cancelled' };
```

### What is stored per item

```text
item_evaluations                 one row per open item
  item          text  key
  version       text  the content hash of the bundle the row was evaluated under
  verdict       json  EvaluationVerdict
  reads         json  string[]
  faults        json  FlowFault[]

wanted_runs                      one row per start intent with no kept result and no attempt going
  item          text
  key           text  unique with item
  step          text
  recipe        text
  input         json
  continues     text  null when the run starts fresh
  fields        json  the run's field bag, which limits and pools match on
  attempt       int   the number the next attempt takes
  wanted_at     int   when the row first appeared; the `oldest` signal reads it
```

### A version

```ts
const loaded = await versions.load({ commit, files });
// → { ok: true, value: { hash: 'b3c1…', deployment: CheckedDeployment } }
//   or { ok: false, failure: [{ kind: 'unknown-worker', recipe: 'build-bug-v1', worker: 'agent-session' }] }
```

```ts
// engine module's port. Adapters: the server's loader, on Bun's bundler, and an in-memory fake in
// the testing package.
interface Versions {
  // Builds the files into one bundle, loads it, and runs `checkDeployment`. A second load of the
  // same files returns the loaded version.
  load(source: VersionSource): Promise<Result<Version, readonly Fault[]>>; // Fault: kit
  find(hash: string): Version | null; // null once the version is unloaded or its draft expired
}

interface VersionSource {
  readonly commit: string;
  readonly files: ReadonlyMap<string, Uint8Array>; // path to bytes, as read from the commit
}

interface Version {
  readonly hash: string; // a content hash of the files and of the kit's version
  readonly deployment: CheckedDeployment; // kit
}

// what an item records, set when it is filed
type ItemVersion = { readonly kind: 'live' } | { readonly kind: 'draft'; readonly hash: string };
```

### The explorer

```ts
const explored = explore({ flow, item, recipes, maxRuns: 20 });
// → {
//     paths: [{ runs: ['build/1=built', 'review/1=passed', 'verify/1=passed', 'merge/1=merged'],
//               verdict: { kind: 'end', reason: 'merged' } }, … ],
//     cut: [],
//     faults: [],
//     examples: [{ step: 'merge', outcome: 'merged', from: 'schema' }],
//   }
```

```ts
// engine module; the testing package and the deployment check call it
interface ExploreInput {
  readonly flow: AnyFlow;
  readonly item: Item<z.ZodObject>;
  readonly recipes: Readonly<Record<string, AnyRecipe>>;
  readonly maxRuns: number; // the most runs on one path
}

interface Exploration {
  readonly paths: readonly ExploredPath[];
  readonly cut: readonly ExploredPath[]; // paths that reached `maxRuns` before they ended or held
  readonly faults: readonly FlowFault[];

  // where each outcome's value came from: the step's `examples`, or built from the schema
  readonly examples: readonly { readonly step: string; readonly outcome: string; readonly from: 'step' | 'schema' }[];
}

interface ExploredPath {
  readonly runs: readonly string[]; // `key=outcome`, `key=failed` or `key=cancelled`, in settle order
  readonly verdict: EvaluationVerdict;
}
```

```ts
// kit: one more field on a step, optional, with one value per outcome
readonly examples?: { readonly [O in keyof Outcomes]?: z.input<Outcomes[O]> };
```

## Constraints

**Evaluation**

- `evaluate` with the same flow, item, history and recipes returns the same evaluation.
- The engine calls the flow's `run` once per evaluation, then drains until no promise can settle.
  It collects every intent recorded by then, whether or not the flow awaited it.
- A handle resolves with the newest `done` entry under its key that no later `retry` entry set
  aside. An entry that settled any other way gives the handle no result.
- A `done` entry whose outcome is in the recipe's `again` gives the handle no result.
- When the flow returns nothing, or is still pending after the drain, the verdict is `waiting`.
- When the history holds a `close` entry, the verdict is `end` with the entry's reason, and the
  engine doesn't call the flow.
- An evaluation with a fault has the verdict `hold`, with the reason `flow fault`, and no intents.
- The engine parses each start's input with the step's input schema. A refused input is a fault.

**Attempts**

- A key is used up when the attempts under it that ended with no kept result, counted since its
  latest `retry` entry, number the recipe's `attempts`.
- A used-up key gets no wanted run, and its handle's `state()` is `used-up`.
- A cancelled attempt spends no attempt. Its key gets no wanted run until a `retry` entry lands.
- When the verdict is `waiting`, and every key and filed item the flow started is used up or
  cancelled, the verdict becomes `hold`, with the reason `attempts used up` and the first used-up
  key.
- A new attempt takes the input of the newest evaluation, and its entry records that input.
- A run with a kept result keeps it when a later evaluation computes a different input for its
  key.

**The stored result**

- The engine evaluates an item again when the item is filed, when an entry lands whose key is in
  the item's stored reads, when a `close` entry lands, and, for an item on `live`, when the live
  version changes.
- The engine writes the item's evaluation, its wanted runs, its filings and its cancels in the
  store transaction that wrote the entry.
- An entry whose key is outside the stored reads changes no row.
- The claim reads `wanted_runs` and never calls `evaluate`.
- A `file` intent files its item once per key, however many evaluations repeat it.
- A `cancel` intent for a key with an attempt going asks dispatch to stop that attempt, once.
- An item whose verdict is `end` has no wanted runs, and each of its attempts still going is
  cancelled.

**Versions**

- The server builds every bundle itself, from the files of one commit, with the kit and zod
  resolved to the server's own copies.
- A deployment imports the kit, the plug-ins the server ships, zod and its own files. A bundle
  that imports anything else fails the load.
- The server loads a version once per content hash, from memory.
- The server holds the live version, the version before it while an attempt that ran under it is
  going, and 20 drafts at most. It refuses a draft put when 20 are loaded.
- A draft expires 24 hours after it is put. An item on an expired or unloaded draft holds with the
  reason `draft expired`.
- An item's version is set when the item is filed, and no call changes it.
- An item on `live` is evaluated under the live commit.
- Limits, pools and relation types come from the live version for every item.
- An attempt records the version hash and the recipe it ran under. Its result is parsed with that
  version's step schema, or with the live version's when that version is unloaded.
- A commit that fails the check loads nothing, and the live version stays.

**The time limit**

- Each evaluation runs under a limit of 100 ms. A flow that passes it is a `timed-out` fault for
  that item, the item holds, and the server carries on with the next item.
- A flow that throws is a `threw` fault for that item alone.

**The explorer**

- For each run the flow starts, the explorer tries every outcome of its step, and `failed` until
  the key is used up.
- For runs going at once, the explorer tries each order in which they can settle.
- For a `cancel` intent, the explorer settles the run as `cancelled`. For a filed item, it tries
  one end reason, `ended`.
- A path that reaches `maxRuns` goes in `cut`, and is no fault.
- The explorer takes an outcome's value from the step's `examples` when the step gives one, and
  otherwise builds the smallest value the outcome's schema accepts. It reports which it used.
- `checkDeployment` runs the explorer over each kind with a `maxRuns` of 20, and reports each
  fault it finds as a `flow-fault`.

## Decisions

- **A flow is evaluated again from stored history.** A run is matched by its key, so a flow whose
  code changed still reads an old item's results.
- **The engine stores what each item wants,** refreshed when the item's history or version
  changes, so the claim's cost doesn't grow with the count of open items.
- **Each item records the version it runs on, set at filing and never changed.** The field gives a
  try on a draft, and assignment for an experiment. It gives no staged rollout: reverting the
  deployment commit is the rollback.
- **The server builds each bundle and runs it in its own process.** A deployment needs no build
  step of its own, and its bundle shares the server's copy of the kit.

## Designer's calls and assumptions

- **A flow reads the history by key alone.** It has no way to list the history or count entries,
  so every dependency of an evaluation is a key the flow named. The option turned down is a count
  over a key prefix, which would refresh an item on every run under the prefix.
- **A fault holds the item and never stops the server.** One bad flow in a draft then costs one
  item. The option turned down is unloading the whole version at its first fault.
- **The explorer builds a value from the schema when a step gives no example.** A flow that
  branches on a value inside an outcome is covered only as far as the examples reach, and the
  exploration says which values were built. The option turned down is a required example for
  every outcome.
- **Assumes Bun never frees a loaded module, at about 10 KB for a small bundle loaded from
  memory.** Measured on Bun 1.4.3 with 5,000 loads, and the repo pins 1.4.5. Before building the
  version cache, the builder loads 1,000 bundles on the pinned Bun and reads the process's memory.
  When the cost per bundle passes 100 KB, the builder lowers the cap on drafts, and says so in the
  pull request.
- **Assumes a `node:vm` timeout around a call costs about 1 microsecond and stops an endless
  loop.** Measured on Bun 1.4.3, and Bun's docs list the option as supported. Before building the
  limit, the builder runs an endless loop under it on the pinned Bun. When the loop runs on, the
  builder evaluates flows in a worker thread, in batches, and ends the thread at the limit.
- **Assumes the timeout covers a flow that awaits.** The measurement was of a synchronous call. The
  builder checks that an endless loop after a flow's first `await` is stopped during the drain,
  and uses the worker thread when it isn't.
- **Assumes a flow over 20,000 items of 10 entries evaluates in under a second, parsing
  included.** Measured on Bun 1.4.3 with an in-memory store. The builder adds a benchmark of a
  full evaluation at 20,000 items, and reports the result in the pull request when it passes
  5 seconds.

## Accepted risks

- **A new live commit evaluates every item on `live` again at once.** It reaches the owner as a
  pause in claims of about a second at 20,000 items. The owner sees it in the runner's status, and
  it ends by itself.
- **A run that a changed flow no longer starts runs to its end, and no flow reads it.** It reaches
  the owner as cost with no use. The plan lists each such run before the commit merges, and the
  owner cancels it by hand.
- **A server restart drops every loaded draft.** It reaches whoever put the draft, whose items
  hold with `draft expired`. They put the draft again and file the items again.

## Builder decides

- The names of internal functions and files.
- How the engine drains a pending flow, and how handles are bound to the history.
- The column types and indexes of the two tables.
- How the explorer prunes paths that reach the same history.

## Out of scope

- The claim, seats, attempts in flight, questions and stops: [dispatch](./dispatch.md).
- Putting a draft, the plan and the try: [developing a deployment](./dev-loop.md).
- The facts written beside each entry: [the record](./record.md).
- A diagram drawn from an exploration. The paths are data, and nothing draws them yet.
