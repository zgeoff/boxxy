# The kit

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md)

Write a deployment and a plug-in with the kit, `@boxxy/kit`: a set of `define*` functions that
return plain typed data, and one check that returns every fault in a deployment's declarations. The
core knows steps, runs, items, limits and workers by name. Everything about one kind of work, such
as what a review returns, lives in a declaration made with the kit.

## Shape

```mermaid
flowchart LR
  plugin[plug-in] -->|"steps, workers"| deployment
  deployment -->|"recipes, flows, kinds, sources, limits, pools"| check[checkDeployment]
  check -->|"checked deployment"| engine
  engine -->|"handles"| flow
  flow -->|"intents"| engine
```

## Contracts

### A step

A step is a published contract: a name, an input, and one output schema per outcome. It leaves out
who runs it. The examples in this doc use two invented steps, `draft` and `check`.
A deployment declares the steps its agents run. A plug-in declares the step each of its function
workers serves, such as the `merge` step of [`@boxxy/github`](./plugins.md#github).

```ts
// a plug-in
export const check = defineStep({
  name: 'check',
  input: z.object({ text: z.string() }),
  outcomes: {
    passed: z.object({}),
    'changes-requested': z.object({ findings: z.array(z.string()) }),
  },
});

// @boxxy/kit
interface Step<Name extends string, Input extends z.ZodObject, Outcomes extends OutcomeSchemas> {
  readonly name: Name; // unique in a deployment
  readonly input: Input;
  readonly outcomes: Outcomes; // add-only once a version with it is live
  // one value per outcome, for tests and for the explorer
  readonly examples?: { readonly [O in keyof Outcomes]?: z.input<Outcomes[O]> };
}

type OutcomeSchemas = Readonly<Record<string, z.ZodObject>>;
// what a flow gets back from a run of the step
type StepResult<S extends AnyStep> = {
  [O in keyof S['outcomes']]: { readonly outcome: O; readonly value: z.output<S['outcomes'][O]> };
}[keyof S['outcomes']];
```

A deployment adds a field to a plug-in's step with `extendStep(step, { input, outcomes })`, under
the same name. The extended step takes the place of its base everywhere in the core, in a plug-in's
own flows too: the engine parses a start with the `step` of the recipe bound to its handle.

### A worker and a recipe

A plug-in declares each kind of worker it hosts: an agent session, a command, a function, or one of
its own. A recipe is one way to run a step: a worker, its settings, and the rules for a run that
fails. [Plug-ins](./plugins.md) declares the workers boxxy ships.

```ts
// the deployment
import { agentSession } from '@boxxy/worker-agent-sdk';

export const draftV1 = defineRecipe(draft, {
  name: 'draft-v1',
  worker: agentSession,
  settings: { agent: 'writer', model: 'claude-opus-5-5', prompt: 'prompts/draft-v1.md' },
  attempts: 2,
  again: ['abandoned'],
  timeoutMinutes: 180,
});

// @boxxy/kit
interface Worker<Name extends string, Settings extends z.ZodObject> {
  readonly name: Name;
  readonly settings: Settings;
  // continue: a run can pick up the session of an earlier run of the same step
  readonly can?: { readonly continue?: boolean };
  // `write` when left out; `read` marks a worker that changes nothing outside boxxy.
  // Dispatch says what `write` means for an item on a draft.
  readonly effects?: 'read' | 'write';
}
// a run that waits in a queue for a person; dispatch hosts it, and its `effects` is `read`
declare const person: Worker<'person', z.ZodObject<{ queue: z.ZodString }>>;

interface Recipe<S extends AnyStep, W extends AnyWorker> {
  readonly name: string; // unique in a deployment; a changed recipe takes a new name
  readonly step: S;
  readonly worker: W;
  readonly settings: z.input<W['settings']>;
  // The most attempts under one key that end with no kept result: failed, lost, timed out, or
  // ended with an outcome in `again`. A person's retry of the key allows this many again.
  readonly attempts: number;
  readonly again?: readonly (keyof S['outcomes'])[];
  readonly timeoutMinutes: number | null; // null for a worker with no time limit, such as a person
}
```

### A function worker

A plug-in can write a worker as one async function from a step's input to one of its outcomes,
which the server hosts. [Plug-ins](./plugins.md#writing-a-plug-in) owns `defineFunctionWorker`,
`hostFunction` and the rule that splits a plug-in into a declaration a deployment imports and a
`/server` entry only a server install imports.

### A flow

A flow is one function, and the engine runs it from the top at every evaluation. `start` records
that the flow wants a run under a key, and returns a handle at once. When the item's history holds a
result under that key, the handle resolves with it. With none, the handle stays pending, and the
evaluation ends there with the runs the flow asked for. A flow is deterministic, and a key means the
same run in every version of the flow. A renamed key leaves its old result unread, and the flow asks
for the run again.

```ts
export const writeFlow = defineFlow({
  name: 'write',
  item: z.object({ brief: z.string() }), // the schema of the item's fields
  steps: { draft, check },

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

A handle separates starting a run from waiting on it. The flow above waits on each run in turn.
With the same handles, a flow runs steps at once, races them, cancels one, starts one and never
waits, and files another item:

```ts
const [a, b] = [draft.start('draft/a', inputA), draft.start('draft/b', inputB)];
const both = await Promise.all([a, b]); // two runs at once

const winner = await first([a, b]); // → { index: 0, result: { outcome: 'drafted', value: { … } } }
(winner.index === 0 ? b : a).cancel();

void check.start('check/early', { text }); // started and never awaited

// files an item of kind `idea`; ignored, it is a hand-off, and awaited, it is a sub-flow
const ended = await items.file('idea', `${item.key}/part-1`, { title, fields: {} });
// → { reason: 'written' }

// @boxxy/kit
interface FlowDeclaration<Fields extends z.ZodObject, Steps extends Readonly<Record<string, AnyStep>>> {
  readonly name: string;
  readonly item: Fields;
  readonly steps: Steps; // the key of each entry is the step's handle name
  // Pure: no I/O, no clock, no random number. A return of nothing means the item waits on the runs
  // and items the flow started.
  readonly run: (
    item: Item<Fields>,
    steps: { readonly [K in keyof Steps]: StepHandle<Steps[K]> },
    tools: FlowTools,
  ) => Promise<Verdict | void> | Verdict | void;
}
// `fields` is the item's fields, parsed by the flow's `item` schema
interface Item<Fields extends z.ZodObject> { readonly key: string; readonly kind: string; readonly title: string; readonly body: string; readonly fields: z.output<Fields> }
interface StepHandle<S extends AnyStep> { start(key: string, input: z.input<S['input']>, options?: StartOptions): Run<StepResult<S>> }
// continues: the key of an earlier run of the same step whose session this run picks up.
// fields: added to the field bag that limits and pools match on.
interface StartOptions { readonly continues?: string | null; readonly fields?: Readonly<Record<string, string>> }

// A run or a filed item, as a flow holds it. Awaiting it never rejects: it resolves with the
// result, or stays pending for the rest of the evaluation.
interface Run<Result> extends PromiseLike<Result> {
  readonly key: string;
  get(): Result | undefined; // the result, or undefined when the history holds none
  // none: no attempt yet. going: an attempt is claimed, or the filed item is open.
  // used-up: its attempts are spent. A filed item is never `used-up`.
  state(): 'none' | 'going' | 'done' | 'used-up' | 'cancelled';
  // For a run, records a cancel. For a filed item, changes nothing: the item is its own work.
  cancel(): void;
}
// `kind` is a kind's name: a flow in a plug-in cannot import the deployment's kinds
interface FlowTools {
  readonly items: { file(kind: string, key: string, filing: Omit<Filing, 'key' | 'kind'>): Run<{ readonly reason: string }> };
}
type Verdict = { readonly kind: 'hold' | 'end'; readonly reason: string };
declare function hold(reason: string): Verdict;
declare function end(reason: string): Verdict;
// resolves with the member whose result landed first in the item's history
declare function first<Result>(runs: readonly Run<Result>[]): Promise<{ readonly index: number; readonly result: Result }>;
```

### A kind and a source

A kind names a sort of work. It picks the flow, and the recipe for each of the flow's steps, by
handle name. A source files items from outside any flow: on a schedule, or on an event that a
plug-in delivers. Its `file` function returns the filings, such as one item of kind `article` each
Monday.

```ts
// the deployment
export const article = defineKind({ name: 'article', flow: writeFlow, recipes: { draft: draftV1, check: checkV1 } });

// @boxxy/kit
interface Kind<F extends AnyFlow> {
  readonly name: string;
  readonly flow: F;
  readonly recipes: { readonly [K in keyof F['steps']]: Recipe<F['steps'][K], AnyWorker> };
}

interface Source<Trigger extends SourceTrigger> {
  readonly name: string;
  readonly on: Trigger;
  readonly file: (fired: Fired<Trigger>) => readonly Filing[]; // pure: the firing time is an argument
}
type SourceTrigger =
  | { readonly kind: 'schedule'; readonly cron: string; readonly timezone: string }
  | { readonly kind: 'event'; readonly name: string; readonly payload: z.ZodType };

interface Filing {
  readonly key: string; // a filing under a key the store holds files nothing
  readonly kind: string;
  readonly title: string;
  readonly body?: string;
  readonly fields: Readonly<Record<string, unknown>>; // parsed by the `item` schema of the kind's flow
}
```

### Limits and pools

Policy is data. A limit and a pool match on a run's field bag, which [dispatch](./dispatch.md)
defines.

```ts
// @boxxy/kit
type FieldFilter = Readonly<Record<string, string | readonly string[]>>; // a list matches any member
// max: the runs that hold a seat at once
interface Limit { readonly name: string; readonly max: number; readonly counts: FieldFilter }
// order: names of planning signals, such as `expedited` and `oldest`
interface Pool { readonly name: string; readonly takes: FieldFilter; readonly order: readonly string[] }
```

### A plug-in, a deployment and the check

```ts
// the deployment
export default defineDeployment({
  name: 'main',
  plugins: [writing, sessions],
  steps: [draft],
  recipes: [draftV1, checkV1],
  flows: [writeFlow],
  kinds: [article],
  limits: [{ name: 'agent-sessions', max: 7, counts: { worker: 'agent-session' } }],
  pools: [{ name: 'all', takes: {}, order: ['expedited', 'oldest'] }],
});

const checked = checkDeployment({ deployment, live, workers, signals });
// → { ok: true, value: CheckedDeployment }
//   or { ok: false, failure: [{ kind: 'outcome-narrowed', step: 'check', outcome: 'changes-requested', path: 'findings' }] }

// @boxxy/kit
interface Plugin {
  readonly name: string;
  readonly steps?: readonly AnyStep[];
  readonly workers?: readonly AnyWorker[];
  readonly recipes?: readonly AnyRecipe[];
  readonly flows?: readonly AnyFlow[];
  readonly kinds?: readonly AnyKind[];
  readonly sources?: readonly AnySource[];
  readonly settings?: z.ZodType; // the schema of the settings a deployment gives this plug-in
}

// The deployment's parts go beside its plug-ins' parts.
interface Deployment extends Omit<Plugin, 'workers' | 'settings'> {
  readonly plugins: readonly Plugin[];
  readonly limits: readonly Limit[];
  readonly pools: readonly Pool[];
  readonly settings?: Readonly<Record<string, unknown>>; // literal values, by plug-in name
}

interface CheckInput {
  readonly deployment: Deployment;
  readonly live: StepContracts | null; // the live version's step contracts; null for a first load
  readonly workers: readonly string[]; // the names of the workers the server can host
  readonly signals: readonly string[]; // the names of the planning signals the server knows
}

// Each step's input and outcomes as JSON Schema, so the contracts cross the API.
type StepContracts = Readonly<Record<string, { readonly input: JsonSchema; readonly outcomes: Readonly<Record<string, JsonSchema>> }>>;

// The deployment with every name resolved: steps (after `extendStep`), recipes, flows, kinds and
// sources as maps by name, the limits and pools, each plug-in's parsed settings, and `contracts`.
// The engine and dispatch read only this.
interface CheckedDeployment { /* the maps named above */ readonly contracts: StepContracts }

declare function checkDeployment(input: CheckInput): Result<CheckedDeployment, readonly Fault[]>;

type Fault =
  | { readonly kind: 'duplicate'; readonly of: 'step' | 'recipe' | 'flow' | 'kind' | 'source' | 'limit' | 'pool' | 'worker'; readonly name: string }
  | { readonly kind: 'outcome-narrowed'; readonly step: string; readonly outcome: string; readonly path: string }
  | { readonly kind: 'outcome-field-required'; readonly step: string; readonly outcome: string; readonly path: string }
  | { readonly kind: 'extension-narrowed'; readonly step: string; readonly schema: 'input' | 'outcomes'; readonly path: string }
  | { readonly kind: 'reserved-field'; readonly flow: string; readonly field: string }
  | { readonly kind: 'unknown-worker'; readonly recipe: string; readonly worker: string }
  | { readonly kind: 'unknown-kind'; readonly source: string; readonly name: string }
  | { readonly kind: 'unknown-signal'; readonly pool: string; readonly signal: string }
  | { readonly kind: 'invalid-settings'; readonly plugin: string; readonly issues: readonly string[] }
  | { readonly kind: 'no-pool'; readonly kindName: string; readonly handle: string }
  | { readonly kind: 'imports-server-package'; readonly module: string }; // a `/server` entry or an adapter
```

## Constraints

- Every `define*` function returns its argument as typed data, and reads no file, clock or
  environment.
- A flow that reads a field a step's outcome lacks, passes an input the step refuses, or binds a
  recipe to the wrong step fails the type check.
- A key belongs to one step for the life of an item. A start of a key that the history, or the same
  evaluation, holds for another step is a fault, and the item holds.
- `start` under a key the history holds a result for starts nothing, and its handle resolves with
  that result. A second `start` of a key in one evaluation returns the first handle.
- `cancel` of a run that has a result changes nothing. A flow's `start` of a cancelled key starts
  nothing. Only a person's retry of the key reopens it, as [the engine](./engine.md) defines.
- When an item ends, each of its runs still going is cancelled. An item it filed carries on.
- A filing under a key the store holds files nothing, and its handle binds to the item that holds
  the key.
- An awaited filed item resolves when that item ends, with its end reason. It stays pending while
  that item holds.
- `extendStep` may add an optional field to an input, add an optional field to an outcome, and add
  an outcome. It removes and narrows nothing.
- Against the live version, a step may add an outcome, and add an optional outcome field. The check
  faults a new field that is required or has a default, as `outcome-field-required`. It faults a
  removed outcome, a removed field and a field that turns required, loses an enum member or changes
  type, as `outcome-narrowed` with the path of what changed.
- A flow's `item` schema declares no field named `step`, `recipe`, `worker`, `kind` or `version`.
- `no-pool` faults a kind's handle that no pool can take, judged on `step`, `recipe`, `worker` and
  `kind` alone.
- `checkDeployment` checks declarations only: it runs no flow. It returns every fault at once, and
  never throws.
- A deployment bundle that imports a plug-in's `/server` entry or an adapter package is the fault
  `imports-server-package`. Server code reaches the server by publish and server deploy only.
- The server's load, `boxxy check` and the plan each run `checkDeployment`. A deployment that one
  refuses runs in none.

## Decisions

- **Definitions are TypeScript.** A flow is a function, so the path from one step's output to the
  next step's input is ordinary code, checked by the compiler.
- **The words are step, recipe, kind, flow, source, limit and pool.** A step is the published
  contract and a recipe is one way to run it, so a new prompt, another agent harness and a try are
  each another recipe for the same step.
- **A flow asks for a set of things, each against a key:** runs in sequence or in parallel, a run
  awaited later or never, a race, a cancel, a filed item. A later need is one more intent.
- **A run belongs to its item,** and work meant to outlive an item is filed as its own item, with
  its own history and its own cost.
- **Cancel is always explicit.** A run that a changed flow no longer starts runs to its end.
- **A step's outcomes are add-only** once live. A change of meaning takes a new step name.

## Designer's calls and assumptions

- **One function shape serves both ways of writing a flow:** awaiting handles, or reading `get()`.
- **Attempts, the `again` outcomes and the timeout sit on the recipe.** They belong to how a step is
  run, and a flow then holds no retry code. The option turned down is an option on each `start`.
- **A flow files an item by the kind's name,** which can come from a step's output. So an unknown
  kind, refused fields and a `continues` on a worker that can't continue are faults at evaluation,
  which [the engine](./engine.md) defines. The check faults a source that names no kind.
- **`first` reads the order results landed in the history.** `Promise.race` over two handles that
  both hold results would pick by position in the array.
- **The handle is a real promise with the methods added.** An object with its own `then` method
  fails the repo's lint, and the repo adds no exception to a lint rule.
- **The kit exports the `person` worker.** The core hosts it, so no plug-in owns it.

## Builder decides

- The names of internal functions and files, the split of types across files, and fault wording.
- The type helpers behind `AnyStep` and the others, so long as a concrete declaration fits its form.

## Out of scope

- How the engine evaluates a flow and stores what it asked for: [the engine](./engine.md).
- How a wanted run gets a seat and a worker, and the field bag: [dispatch](./dispatch.md).
- The plug-ins boxxy ships, and how a server install loads them: [plug-ins](./plugins.md).
