# The engine

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md)

The engine turns an item's history into what the item wants next. It runs the item's [flow](./kit.md#a-flow) with handles bound to the history, and the server stores what the flow asked for, so that [the claim](./dispatch.md) reads a list of wanted runs and never runs a flow. Deployment code runs in a child process, the evaluator, and never in the server's own process.

## Shape

```mermaid
flowchart LR
  source[deployment source] -->|"build"| version[(stored version)]
  cause[entry, edit, claim, version change] -->|"counts a change"| stored[(stored evaluation)]
  stored -->|"stale items"| refresh[refresh loop]
  version -->|"bundle"| evaluator[evaluator process]
  refresh -->|"item, history, going keys"| evaluator
  evaluator -->|"intents, verdict, reads"| refresh
  refresh -->|"wanted runs, filings, cancels"| stored
  stored -->|"wanted runs"| claim[the claim]
```

## Contracts

### An evaluation

```ts
const evaluation = await evaluate({ flow, item, history, going: ['verify/1'], recipes });
// → {
//     intents: [
//       { kind: 'start', key: 'build/2', step: 'build', recipe: 'build-bug-v1', state: 'wanted',
//         input: { plan: null, findings: [ … ] }, continues: 'build/1', fields: {} },
//     ],
//     verdict: { kind: 'waiting' },
//     reads: ['build/1', 'review/1', 'verify/1', 'build/2'],
//     faults: [],
//   }
```

```ts
// engine lib (`@boxxy/engine`). Pure: it reads no store, clock or environment, and awaits nothing
// but the flow's own promises.
interface EvaluateInput {
  readonly flow: AnyFlow; // kit
  readonly item: Item<z.ZodObject>; // kit; `fields` as stored, parsed here by the flow's schema
  readonly history: readonly HistoryEntry[]; // oldest first
  // the keys with an attempt that has not settled, and the keys of filed items that are open
  readonly going: readonly string[];
  // The item's kind: the flow's handle name (the key in its `steps`) to recipe. The engine takes
  // each handle's step from its recipe, so a step a deployment extended is the one it parses with.
  readonly recipes: Readonly<Record<string, AnyRecipe>>;
}

declare function evaluate(input: EvaluateInput): Promise<Evaluation>;

interface Evaluation {
  // one per key the flow started that holds no kept result and no cancel, then each cancel and
  // filing, in the order the flow asked
  readonly intents: readonly Intent[];
  readonly verdict: EvaluationVerdict;
  // every key the flow started, peeked at, cancelled or filed, whether or not the history holds it
  readonly reads: readonly string[];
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
  | { readonly kind: 'file'; readonly key: string; readonly filing: Filing }; // kit

type EvaluationVerdict =
  | { readonly kind: 'waiting' }
  // `key`: the run a person's retry reopens, when the hold comes from a used-up key
  | { readonly kind: 'hold'; readonly reason: string; readonly key: string | null }
  | { readonly kind: 'end'; readonly reason: string };

type FlowFault =
  | { readonly kind: 'threw'; readonly message: string }
  | { readonly kind: 'timed-out'; readonly limitMs: number } // set by the server, never by `evaluate`
  // `steps`: step names, or `filing` when the key also names a filed item
  | { readonly kind: 'key-for-two-steps'; readonly key: string; readonly steps: readonly [string, string] }
  | { readonly kind: 'input-refused'; readonly key: string; readonly step: string; readonly issues: readonly string[] }
  | { readonly kind: 'fields-refused'; readonly issues: readonly string[] } // the item's fields
  | { readonly kind: 'continues-unknown'; readonly key: string; readonly continues: string }
  | { readonly kind: 'cannot-continue'; readonly key: string; readonly recipe: string } // its worker can't
  // the two below are set by the refresh loop, which knows the version's kinds
  | { readonly kind: 'unknown-kind'; readonly key: string; readonly filedKind: string } // a filing's kind
  | { readonly kind: 'filing-refused'; readonly key: string; readonly issues: readonly string[] } // its fields
  // from the explorer alone: every run settled, and the flow neither ended, held nor asked for more
  | { readonly kind: 'stuck'; readonly path: readonly string[] };
```

### The history

```ts
// model lib. `sequence` counts the entries of one item, from 1, and `first` reads it.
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
  // an item filed under `key` has ended; the handle for `key` resolves with the reason
  | { readonly kind: 'filed-item-ended'; readonly sequence: number; readonly key: string; readonly reason: string }
  // a person reopens a key: it gets a fresh budget of attempts, and a kept result or a cancel
  // under it is set aside
  | { readonly kind: 'retry'; readonly sequence: number; readonly key: string }
  // a person answers a question a worker asked; no flow reads it, and it refreshes nothing
  | { readonly kind: 'answer'; readonly sequence: number; readonly key: string; readonly answer: string }
  // a person closes the item, whatever its flow says
  | { readonly kind: 'close'; readonly sequence: number; readonly reason: string };
```

[The record](./record.md) owns `Settled`. A lever that only orders the queue, such as defer or expedite, is no history entry: [dispatch](./dispatch.md) reads it.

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
  wanted_at     int   when the key was first wanted since its latest retry; `oldest` reads it
```

### Versions and the evaluator

```ts
const put = await versions.put({ commit: '4be1…', files });
// → { ok: true, value: { hash: 'b3c1…', manifest: { kinds: [ … ], limits: [ … ], pools: [ … ] } } }
//   or { ok: false, failure: [{ kind: 'unknown-worker', recipe: 'build-bug-v1', worker: 'agent-session' }] }

const evaluation = await evaluator.evaluate({ version: 'b3c1…', item, history, going });
const parsed = await evaluator.parse({ version: 'b3c1…', step: 'build', outcome: 'built', value });
// → { ok: true, value: { pullRequest: { … } } }   or { ok: false, failure: ['pullRequest: required'] }
```

```ts
// engine lib. The one build function: the CLI, CI and the server all call it. Pure: the bundler
// is an argument.
declare function buildVersion(files: VersionSource['files'], bundler: Bundler): Promise<Result<Built, readonly string[]>>;

interface Built {
  readonly bundle: Uint8Array;
  readonly hash: string; // the content hash of `bundle`
}

// model lib's ports. `Bundler` turns source files into one module, and refuses an import outside
// the allowed list. Adapters: a bundler on Bun and a child process, wired by the server and
// the CLI; in-memory fakes that call `evaluate` directly, in the repo's tests.
interface Versions {
  // Builds the source with `buildVersion`, loads the bundle in an evaluator, runs
  // `checkDeployment` there, and stores the bundle.
  put(source: VersionSource): Promise<Result<Version, readonly Fault[]>>; // Fault: kit
  find(hash: string): Version | null; // null once the bundle is no longer stored
}

interface VersionSource {
  readonly commit: string | null; // null for a draft
  readonly files: ReadonlyMap<string, Uint8Array>; // source files, path to bytes
}

interface Version {
  readonly hash: string; // the content hash of the built bundle, plug-in code included
  // the checked deployment as data: kinds, recipes, limits, pools, and each step's contract; the
  // flows and schemas stay in the evaluator
  readonly manifest: DeploymentManifest;
}

interface Evaluator {
  // looks up the item's kind in the version, and calls `evaluate` in that version's process
  evaluate(request: EvaluateRequest): Promise<Evaluation>;
  // parses a start's settings, an outcome's value or a filing's fields with the version's schema
  parse(request: ParseRequest): Promise<Result<unknown, readonly string[]>>;
}

// model lib: what an item records, set when it is filed. `pinned.version` is the version hash of
// a draft or a challenger.
type ItemVersion = { readonly kind: 'live' } | { readonly kind: 'pinned'; readonly version: string };
```

### The explorer

The explorer is not in the first version. It runs in `boxxy check --explore` and in tests, and never when the server loads a version.

```ts
const explored = await explore({ flow, item, recipes, budget: 10_000 });
// → { paths: [{ runs: ['build/1=built', 'review/1=passed', 'merge/1=merged'],
//               verdict: { kind: 'end', reason: 'merged' } }, … ],
//     faults: [], unbuilt: [], stoppedAtBudget: false }
```

```ts
// engine lib
interface ExploreInput extends Omit<EvaluateInput, 'history' | 'going'> {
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
- The engine calls the flow's `run` once per evaluation, then drains until no promise can settle. It collects every intent recorded by then, whether or not the flow awaited it.
- A handle resolves with the newest `done` entry under its key that no later `retry` entry set aside. An entry that settled any other way, or whose outcome is in the recipe's `again`, gives the handle no result.
- A handle's `state()` is `done` with a kept result, else `cancelled` with a `cancel` entry that no retry set aside, else `going` with its key in `going`, else `used-up`, else `none`.
- A key belongs to one step, or to one filing, for the life of the item. A start under a key whose `attempt` or `cancel` entry names another step, a second step under one key in one evaluation, and a key both started and filed under are each a `key-for-two-steps` fault.
- The handle of a filed item resolves with the reason of the `filed-item-ended` entry under its key. Its `state()` is `done` with that entry, else `going`.
- When the history holds a `close` entry, the verdict is `end` with the entry's reason, and the engine doesn't call the flow.
- When the flow returns nothing, or is still pending after the drain, the verdict is `waiting`.
- When the verdict is `waiting` and nothing the flow started can still settle, the verdict becomes `hold`. With a used-up key, the reason is `attempts used up` and the key is the first used-up key in intent order. With none, the reason is `nothing to wait for` and the key is null. Something can still settle while a start is `wanted` or `going`, or a filed item is open.
- An evaluation with a fault has the verdict `hold`, with the reason `flow fault`, and no intents.
- A verdict of `hold` from the flow keeps the runs the flow started wanted.
- An item whose kind the version lacks holds with the reason `kind removed`.

**Attempts and cancels**

- A key is used up when the attempts under it that settled with no kept result, counted since its latest `retry` entry, number the recipe's `attempts`. A returned attempt writes no entry and counts for nothing here. [The record](./record.md) defines the display number and this budget side by side.
- A new attempt takes the input of the newest evaluation, and its entry records that input.
- A run with a kept result keeps it when a later evaluation computes a different input for its key.
- A cancel writes a `cancel` entry for the key in the transaction that stores the evaluation, whether or not an attempt is going. A flow never starts a cancelled key again: its start gets no wanted run. A person's `retry` entry under the key reopens it.
- `cancel()` on the handle of a filed item changes nothing.

**Filings**

- A `file` intent files its item once per key. Under a key the store already holds, it files nothing, and the handle follows the item that holds the key.
- When an item ends, the transaction that ends it writes a `filed-item-ended` entry into each open item whose stored `filings` hold its key. A filing that binds to an item that has already ended gets the entry in the transaction that stores the evaluation.
- Before the refresh loop files anything, it checks each `file` intent: the version has the kind, and the kind's schema accepts the fields. A filing that fails either is an `unknown-kind` or a `filing-refused` fault on the filing item, which holds with `flow fault` and files nothing.
- A filed item is stored stale and evaluated by the refresh loop. No evaluation runs inside another.
- An item whose own fields its flow's schema refuses, such as after an edit, holds with a `fields-refused` fault.

**The stored evaluation**

- Each of these causes adds 1 to the item's `changes`, in the transaction that wrote the cause: the filing of the item; a history entry, other than an answer, whose key is in the stored reads; a `close` entry; an edit of the item; a claim or a settle under one of its keys, since each changes `going`; a filed item's end; and, for an item on `live`, a change of the live version.
- The refresh loop reads a stale item's `changes` with its other inputs, and evaluates it in the evaluator, outside any store transaction. It then writes the evaluation, the wanted runs, the filings and the cancel entries in one transaction, and sets `evaluated_changes` to the value it read.
- When `changes` moved while the evaluator ran, the loop writes nothing and evaluates the item again.
- The claim skips every wanted run of a stale item, and never calls the evaluator.
- A wanted row is written per `(item, key)`. It takes the newest evaluation's input, recipe, `continues` and fields, and is removed when its key leaves the `wanted` starts.
- An item whose verdict is `end` has no wanted runs, and each of its keys with an attempt going gets a `cancel` entry.

**Versions**

- The server builds every bundle itself, from source files: a commit's for the live version and for a challenger, and the files a caller puts for a draft. The hash is always the server's.
- A deployment imports the kit, published plug-ins, zod and its own files. A bundle that imports anything else fails the put. The bundle holds every import but the kit and zod, which resolve to the evaluator's own copies.
- An item's version is set when the item is filed, and no call changes it. An item on `live` is evaluated under whichever version is live, so a revert of the live commit moves it.
- Limits, pools and the planning signals come from the live version for every item.
- An attempt records the hash of the version it was claimed under, and its result is parsed with that version's schema. The server keeps a version's bundle stored while an open item is pinned to it or an attempt claimed under it is unsettled, and loads it again after a restart.
- The server holds 20 drafts at most, and refuses a put past that. A draft expires 24 hours after it is put. A challenger has no expiry. Once a challenger is removed, no new item is assigned to it, and each item pinned to it runs on it until the item ends.
- An item pinned to a draft that has expired holds with the reason `draft expired`, and gets no further evaluation.
- A source that fails the build or the check stores nothing, and the live version stays.
- A stored value is never parsed again, so a flow reads a field that a later version added as absent from an older result. [The check](./kit.md) lets a live step's outcome gain only such a field.

**The evaluator**

- The server runs deployment code only in an evaluator: a child process with an empty environment, no store handle and no credential. It gets each request's data over its pipe and nothing else.
- The server starts every evaluator with no network access. On a host that can't give that, the server loads the live version, which is reviewed code, and refuses every draft and challenger put with a declared error.
- One evaluator runs per loaded version. The server kills an evaluator that passes 100 ms on one evaluation or one parse, or 2 seconds on a load, and starts another for the next request.
- An evaluation that was killed is a `timed-out` fault for its item, and a flow that throws is a `threw` fault. The item holds, and the loop carries on with the next item.

**The explorer**

- For each run the flow starts, the explorer tries every outcome of its step, and `failed` until the key is used up. For runs going at once, it tries each order in which they can settle.
- For a `cancel` intent, the explorer settles the run as `cancelled`. For a filed item, it tries one end reason, `ended`.
- The explorer takes an outcome's value from the step's `examples` when the step gives one, and otherwise builds the smallest value the outcome's schema accepts. It skips an outcome it can't build a value for, and lists it in `unbuilt`.
- The explorer stops at `budget` evaluations, and sets `stoppedAtBudget`.

## Decisions

- **A flow is evaluated again from stored history.** A run is matched by its key, so a flow whose code changed still reads an old item's results.
- **The server stores what each item wants,** so the claim's cost doesn't grow with the count of open items.
- **Each item records the version it runs on, set at filing and never changed.** With this field, the owner tries a draft on chosen items and assigns items to a challenger. The owner gets no staged rollout: to roll back, the owner reverts the deployment commit.
- **The server builds each bundle itself.** A deployment needs no build step of its own.

## Designer's calls and assumptions

- **Deployment code runs in a child process.** A draft is code nobody reviewed, and a time limit inside the server's process stops only synchronous code. The option turned down is a `node:vm` context in the server's process.
- **An evaluation runs outside the store's transaction, and a change count covers the gap.** The store's write lock is then never held while deployment code runs. The option turned down is to evaluate in the transaction that wrote the cause.
- **A flow reads the history by key alone.** It has no way to list the history or count entries, so every dependency of an evaluation is a key the flow named. The option turned down is a count over a key prefix, which would refresh an item on every run under the prefix.
- **A fault holds the item and never stops the server.** One bad flow in a draft then costs one item. The option turned down is removing the whole version at its first fault.
- **A person's retry adds a budget and never restarts the attempt number.** One attempt number then names one attempt for the life of the key.
- **The first version starts from an empty store.** The tables of the system this design replaces are not kept or migrated.
- **Assumes an evaluator answers one evaluation in under 1 ms, the pipe included,** so 20,000 items on `live` refresh in under 20 seconds after a new live commit. A flow over 20,000 items of 10 entries ran in under a second in one process on Bun 1.4.3. The builder adds a benchmark of the refresh at 20,000 items through the child process. When it passes 60 seconds, the builder sends items to the evaluator in batches, and says so in the pull request.
- **Assumes a loaded bundle costs about 10 KB of an evaluator's memory.** Measured on Bun 1.4.3. A removed version's evaluator exits, which frees that memory.

## Accepted risks

- **A new live commit marks every item on `live` stale at once.** It reaches the owner as a pause in claims while the loop works through them. The runner's status shows the count of stale items, and the pause ends by itself.
- **A run that a changed flow no longer starts runs to its end, and no flow reads it.** It reaches the owner as cost with no use. The plan lists each such run before the commit merges, and the owner cancels it by hand.

## Open questions

- **For the owner: how the server's host denies an evaluator the network.** A draft's flow gets an item and its history, and with a connection it could send them out unseen. A network namespace for the child process is one way, and an egress rule on the host is another. Until it is settled, the server refuses every draft and challenger, and loads live commits only.

## Builder decides

- The names of internal functions and files.
- How the engine drains a pending flow, and how handles are bound to the history.
- The column types and indexes of the two tables, and how `wanted_at` survives a claim.
- Whether the bundler and the child process share one adapter package.
- A parse of a `done` value that was killed at the time limit settles the attempt as `failed`.
- The shape of `DeploymentManifest`, `EvaluateRequest` and `ParseRequest`, provided they are plain data.
- How the explorer prunes paths that reach the same history.

## Out of scope

- The claim, seats, attempts in flight, questions and stops, and the store's other tables: [dispatch](./dispatch.md).
- The build function, putting a draft, the plan and the try: [developing a deployment](./dev-loop.md).
- The facts written beside each entry: [the record](./record.md).
- A diagram drawn from an exploration. The paths are data, and nothing draws them yet.
