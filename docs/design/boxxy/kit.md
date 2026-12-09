# The kit

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md)

Write a deployment and a plug-in with the kit, `@boxxy/kit`: a set of `define*` functions that
return plain typed data, and one check that returns every fault in a deployment's declarations. The
core knows steps, runs, items, limits and workers by name. Everything about one sort of work, such
as what a review returns, lives in a declaration made with the kit. [Flows](./flows.md) owns the
flow, the one declaration that is a function.

## Shape

```mermaid
flowchart LR
  plugin[plug-in] -->|"steps, workers"| deployment
  deployment -->|"recipes, flows, item types, sources, limits, pools"| check[checkDeployment]
  check -->|"checked deployment"| engine
  plugin -->|"/server entry"| server[server install]
  server -->|"hosts workers"| dispatch
```

## Contracts

### A step

A step is a published contract: a name, an input, and one output schema per outcome. It leaves out
who runs it. The examples in this doc use two invented steps, `draft` and `check`. A deployment
declares the steps its agents run. A plug-in declares the step each of its functions serves, such
as the `merge` step of [`@boxxy/github`](./plugins.md#github).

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

A plug-in declares each sort of worker it hosts: an agent session, a command, a function, or one of
its own. A recipe is one way to run a step: a worker, its settings, and the rules for a run that
fails. [Plug-ins](./plugins.md) declares the workers boxxy ships.

```ts
// the deployment
import { agentSession } from '@boxxy/worker-agent-sdk';

export const draftV1 = defineRecipe(draft, {
  name: 'draft-v1',
  worker: agentSession,
  settings: {
    agent: 'writer',
    model: 'claude-opus-5-5',
    effort: 'high',
    prompt: 'prompts/draft-v1.md',
    tools: ['Read', 'Edit', 'Write'],
  },
  attempts: 2,
  again: ['abandoned'],
  timeoutMinutes: 180,
});

// @boxxy/kit. A worker's settings schema marks each setting that names a file or a folder in the
// deployment, such as a prompt, with `deploymentFile()`. The version stores what each
// names, and the start hands it to the worker.
declare function deploymentFile(): z.ZodString;

interface Worker<Name extends string, Settings extends z.ZodObject> {
  readonly name: Name;
  readonly settings: Settings;
  // continue: a run can pick up the session of an earlier run of the same step
  readonly can?: { readonly continue?: boolean };
  // `write` when left out; `read` marks a worker that changes nothing outside boxxy.
  // Dispatch says what `write` means for an item on a draft.
  readonly effects?: 'read' | 'write';
}

interface Recipe<S extends AnyStep, W extends AnyWorker> {
  readonly name: string; // unique in a deployment; a changed recipe takes a new name
  readonly step: S;
  readonly worker: W;
  readonly settings: z.input<W['settings']>;
  // The most attempts under one key that end with no kept result: failed, timed out, or ended
  // with an outcome in `again`. A person's retry of the key allows this many again.
  readonly attempts: number;
  // The most returns under one key: a full host, a usage limit or a lost attempt. Default 10.
  // A person's retry of the key allows this many again.
  readonly returnedMax?: number;
  readonly again?: readonly (keyof S['outcomes'])[];
  readonly timeoutMinutes: number | null; // null for no time limit
}
```

### A function

A plug-in can write a step's work as one async function from the step's input to one of its
outcomes. The kit's one generic worker, `fn`, runs every function, and the server hosts it. A recipe
names the function by passing its declaration to `fn`, so every recipe's `worker` names a sort of
worker. A
function can't continue a run, and it serves one step. When a flow needs a fact about the world,
such as the paths a change touched, a function step fetches it, and the record keeps what the flow
knew when it decided.

```ts
// a plug-in's declaration entry, which a deployment imports: a typed handle with no body
export const lengthCheck = defineFunction({
  name: 'length-check',
  step: check,
  settings: z.object({ maxWords: z.number() }),
  effects: 'read',
});

// the deployment
export const checkV1 = defineRecipe(check, {
  name: 'check-v1',
  worker: fn(lengthCheck), // a type error unless lengthCheck serves `check`
  settings: { maxWords: 200 }, // typed from lengthCheck's settings
  attempts: 1,
  timeoutMinutes: 5,
});

// the plug-in's `/server` entry, which only a server install imports
export const lengthCheckBody = hostFunction(lengthCheck, async (input, { settings }) => {
  const words = input.text.split(/\s+/).length;
  return words <= settings.maxWords
    ? { outcome: 'passed', value: {} }
    : { outcome: 'changes-requested', value: { findings: [`${words} words`] } };
});
```

[`@boxxy/github`](./plugins.md#github) is a function that writes.

```ts
// @boxxy/kit
declare function defineFunction<S extends AnyStep, Settings extends z.ZodObject>(fn: {
  name: string; // unique among the server's functions
  step: S; // the one step this function serves
  settings: Settings; // what a recipe sets
  effects?: 'read' | 'write'; // `write` when left out
}): FunctionHandle<S, Settings>;

// The generic worker. Its name is `fn` for every function, so a limit or a pool names function
// work as one kind; the recipe's stored version names the function as a string beside it.
declare function fn<S extends AnyStep, Settings extends z.ZodObject>(
  handle: FunctionHandle<S, Settings>,
): FunctionWorker<S, Settings>; // a Worker named 'fn' that cannot continue a run

// @boxxy/kit/server
declare function hostFunction<S extends AnyStep, Settings extends z.ZodObject>(
  handle: FunctionHandle<S, Settings>,
  run: (input: z.output<S['input']>, context: FunctionContext<Settings>) => Promise<StepResult<S>>,
): FunctionBody; // the server's `fn` worker runs it

interface FunctionContext<Settings extends z.ZodObject> {
  readonly settings: z.output<Settings>; // the recipe's settings
  readonly signal: AbortSignal; // aborted by `stop`, and when the recipe's timeout passes
  readonly attemptId: string;
  // the try this attempt runs for, null for an item that is not on a draft; a function that
  // writes confines its writes to it, as its plug-in defines
  readonly try: { readonly id: string } | null;
}
```

A process has the same shape: `defineProcess` declares its handle, a recipe writes
`worker: proc(handle)`, and a plug-in hosts the command through
[`hostProcess`](./plugins.md#worker-process). Both handles live in the kit, so a deployment declares
every step's worker from one package.

```ts
// @boxxy/kit
declare function defineProcess<S extends AnyStep, Settings extends z.ZodObject>(process: {
  name: string; // unique among the server's processes
  step: S; // the one step this process serves
  settings: Settings; // what a recipe sets
  effects?: 'read' | 'write'; // `write` when left out
}): ProcessHandle<S, Settings>;

// The generic worker. Its name is `proc` for every process, so a limit or a pool names process work
// as one kind; the recipe's stored version names the process as a string beside it.
declare function proc<S extends AnyStep, Settings extends z.ZodObject>(
  handle: ProcessHandle<S, Settings>,
): ProcessWorker<S, Settings>; // a Worker named 'proc' that cannot continue a run
```

### An item type and a source

An item type is a name, the schema of its items' fields, and a route. The route picks the flow that
runs each new item. Filing, sources, limits and pools read the fields through the item type's
schema, and the chosen flow parses them with its own `input`, so the flow sees only the fields it
declares. A source files items from outside any flow: on a schedule, or on an event that a plug-in
delivers. Its `file` function returns the filings, such as one item of type `article` each Monday.

```ts
// the deployment
export const weekly = defineSource({
  name: 'weekly-article',
  on: schedule('0 9 * * 1', { timezone: 'Europe/London' }),
  file: ({ firedAt }) => [
    { key: `article/${firedAt.slice(0, 10)}`, type: 'article', title: 'This week', fields: { brief: '' } },
  ],
});

export const article = defineItemType({
  name: 'article',
  schema: z.object({ brief: z.string(), urgent: z.boolean().default(false) }),
  flow: writeFlow, // a constant route; a type error unless an article has what writeFlow's input needs
});

// a split for an experiment is a route: half of new essays run a terser variant of the flow
export const essay = defineItemType({
  name: 'essay',
  schema: z.object({ brief: z.string(), urgent: z.boolean().default(false) }),
  route: (item) => (hashKey(item.key) % 2 === 0 ? writeFlow : writeFlowTerse),
});

// @boxxy/kit
declare function defineItemType<Name extends string, Schema extends z.ZodObject>(
  itemType: { name: Name; schema: Schema } & (
    | { flow: Flow<z.output<Schema>> }
    | { route: (item: RouteView<z.output<Schema>>) => Flow<z.output<Schema>> } // pure, like a flow
  ),
): ItemType<Name, Schema>;

interface ItemType<Name extends string, Schema extends z.ZodObject> {
  readonly name: Name; // kept as a literal, so `boxxy.Item` carries it as `type`
  readonly schema: Schema; // the item's fields
}

interface RouteView<Fields> {
  readonly key: string;
  readonly title: string;
  readonly fields: Fields; // parsed by the item type's schema
}

// a deterministic hash, so a split gives the same flow for the same key in every evaluator
declare function hashKey(key: string): number;

interface ReporterBinding {
  readonly via: AnyReporter; // a reporter a plug-in declares
  readonly settings: unknown; // parsed by the reporter's settings schema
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
  readonly type: string; // the item type's name
  readonly title: string;
  readonly body?: string;
  readonly fields: Readonly<Record<string, unknown>>; // parsed by the item type's schema
}
```

### Types read back from the kit

The kit exports types that read a type back off a kit object, as `z.infer` does off a schema. A
deployment imports them through a namespace:

```ts
import type * as boxxy from '@boxxy/kit';

type Article = boxxy.Item<typeof article>; // { key; type: 'article'; title; body; fields: { brief; urgent } }
type WriteInput = boxxy.Input<typeof writeFlow>; // a flow's input, or a step's: `boxxy.Input<typeof draft>`
type DraftOutcome = boxxy.Outcome<typeof draft>; // a step's outcome union
type DraftSettings = boxxy.Settings<typeof draftV1>; // a recipe's, a worker's or a function's settings
type GoAhead = boxxy.Message<typeof landFlow, 'goAhead'>; // a message a flow receives
type Landed = boxxy.Report<typeof landFlow, 'landed'>; // a report a flow sends
```

### Limits and pools

A limit caps the runs that hold a seat at once, and a pool is a queue with an order. Both match a
run by kit objects, and a pool's order is a sort key the deployment writes. A run's urgency is a
field of the owner's item type, such as `urgent`, which a person sets by editing the item.

```ts
// the deployment
export const agentSessions = defineLimit({
  name: 'agent-sessions',
  max: 7,
  counts: { worker: agentSession },
});

export const builds = definePool({
  name: 'builds',
  takes: { step: build, type: bug }, // `run.item` is then typed by bug's schema
  order: (run) => [run.item.urgent ? 0 : 1, run.wantedAt], // ascending, element by element
});

// @boxxy/kit
declare function defineLimit<M extends Match>(limit: { name: string; max: number; counts: M }): Limit<M>;
declare function definePool<M extends Match>(pool: {
  name: string;
  takes: M;
  order: (run: RunView<M>) => SortKey; // pure, like a flow
}): Pool<M>;

// Each key is a list of matches any member. Item fields are those of the item types the match
// admits, and the type check refuses a field none of them declares.
interface Match {
  readonly step?: AnyStep | readonly AnyStep[];
  readonly recipe?: AnyRecipe | readonly AnyRecipe[];
  readonly worker?: AnyWorker | readonly AnyWorker[];
  readonly type?: AnyItemType | readonly AnyItemType[];
  readonly version?: 'live' | 'draft';
  readonly item?: Readonly<Record<string, string | number | boolean | readonly (string | number | boolean)[]>>;
}

interface RunView<M extends Match> {
  readonly item: ItemFieldsOf<M>; // the item's fields, typed by the admitted item types' schemas
  readonly step: string;
  readonly recipe: string;
  readonly wantedAt: number; // ms since the epoch; when the key was first wanted since its latest retry
  readonly filedAt: number; // ms since the epoch; when the item was filed, for an oldest-first order
}

type SortKey = readonly (string | number | boolean | null)[]; // null sorts last
```

### A plug-in, a deployment and the check

A plug-in publishes two entries. A deployment imports the declaration entry, which holds the
plug-in's steps, workers, functions, processes, reporters, recipes, flows and item types. A server install
imports the `/server` entry, which holds the code that runs each worker, function, process and reporter. A change to a
worker's code reaches the server when its package is published and the server is deployed, never
when a deployment commit merges.

```ts
// the deployment
export default defineDeployment({
  name: 'main',
  plugins: [writing, sessions],
  steps: [draft],
  recipes: [draftV1, checkV1],
  flows: [writeFlow, writeFlowTerse],
  itemTypes: [article, essay],
  limits: [agentSessions],
  pools: [definePool({ name: 'all', takes: {}, order: (run) => [run.wantedAt] })],
});

const checked = checkDeployment({ deployment, live, workers, functions, processes, reporters });
// → { ok: true, value: CheckedDeployment }
//   or { ok: false, failure: [{ kind: 'outcome-narrowed', step: 'check', outcome: 'changes-requested', path: 'findings' }] }

// @boxxy/kit
interface Plugin {
  readonly name: string;
  readonly steps?: readonly AnyStep[];
  readonly workers?: readonly AnyWorker[];
  readonly functions?: readonly AnyFunctionHandle[];
  readonly processes?: readonly AnyProcessHandle[];
  readonly reporters?: readonly AnyReporter[];
  readonly recipes?: readonly AnyRecipe[];
  readonly flows?: readonly AnyFlow[];
  readonly itemTypes?: readonly AnyItemType[];
  readonly sources?: readonly AnySource[];
  readonly settings?: z.ZodType; // the schema of the settings a deployment gives this plug-in
}

// The deployment's parts go beside its plug-ins' parts.
interface Deployment extends Omit<Plugin, 'workers' | 'functions' | 'processes' | 'reporters' | 'settings'> {
  readonly plugins: readonly Plugin[];
  readonly limits: readonly Limit[];
  readonly pools: readonly Pool[];
  readonly settings?: Readonly<Record<string, unknown>>; // literal values, by plug-in name
}

interface CheckInput {
  readonly deployment: Deployment;
  readonly live: StepContracts | null; // the live version's step contracts; null for a first load
  readonly workers: readonly string[]; // the names of the workers the server can host
  readonly functions: readonly string[]; // the names of the functions the server's `fn` runs
  readonly processes: readonly string[]; // the names of the processes the server's `proc` runs
  readonly reporters: readonly string[]; // the names of the reporters the server can host
}

// Each step's input and outcomes as JSON Schema, so the contracts cross the API.
type StepContracts = Readonly<Record<string, { readonly input: JsonSchema; readonly outcomes: Readonly<Record<string, JsonSchema>> }>>;

// The deployment with every name resolved: steps (after `extendStep`), recipes, flows, item types
// and sources as maps by name, the limits and pools, each plug-in's parsed settings, and
// `contracts`.
// The engine and dispatch read only this.
interface CheckedDeployment { /* the maps named above */ readonly contracts: StepContracts }

declare function checkDeployment(input: CheckInput): Result<CheckedDeployment, readonly Fault[]>;

type Fault =
  | { readonly kind: 'duplicate'; readonly of: 'step' | 'recipe' | 'flow' | 'item-type' | 'source' | 'limit' | 'pool' | 'worker' | 'function' | 'process' | 'reporter'; readonly name: string }
  | { readonly kind: 'outcome-narrowed'; readonly step: string; readonly outcome: string; readonly path: string }
  | { readonly kind: 'outcome-field-required'; readonly step: string; readonly outcome: string; readonly path: string }
  | { readonly kind: 'extension-narrowed'; readonly step: string; readonly schema: 'input' | 'outcomes'; readonly path: string }
  | { readonly kind: 'reserved-field'; readonly itemType: string; readonly field: string }
  | { readonly kind: 'unknown-worker'; readonly recipe: string; readonly worker: string }
  | { readonly kind: 'unknown-function'; readonly recipe: string; readonly function: string }
  | { readonly kind: 'unknown-process'; readonly recipe: string; readonly process: string }
  // the server's put only: the worker's plug-in refused the recipe, such as an agent out of scope
  | { readonly kind: 'recipe-refused'; readonly recipe: string; readonly reason: string }
  | { readonly kind: 'unknown-reporter'; readonly flow: string; readonly reporter: string }
  | { readonly kind: 'report-unbound'; readonly flow: string; readonly report: string }
  // an item type's constant `flow` whose input needs a field the item type's schema lacks or types
  // otherwise, judged on the two JSON Schemas
  | { readonly kind: 'route-mismatch'; readonly itemType: string; readonly flow: string; readonly path: string }
  | { readonly kind: 'unknown-item-type'; readonly source: string; readonly name: string }
  | { readonly kind: 'invalid-settings'; readonly plugin: string; readonly issues: readonly string[] }
  | { readonly kind: 'no-pool'; readonly flow: string; readonly handle: string }
  | { readonly kind: 'imports-server-package'; readonly module: string }; // a `/server` entry or an adapter
```

## Constraints

- Every `define*` function returns its argument as typed data, and reads no file, clock or
  environment.
- When the server was down past one or more of a schedule's fire times, the schedule fires once,
  for the most recent missed time. A source keys its filings by the fire time, so a repeated fire
  files nothing.
- A flow that binds a recipe to the wrong step, or leaves a report with no reporter, fails the type
  check.
- `extendStep` may add an optional field to an input, add an optional field to an outcome, and add
  an outcome. It removes and narrows nothing.
- Against the live version, a step may add an outcome, and add an optional outcome field. The check
  faults a new field that is required or has a default, as `outcome-field-required`. It faults a
  removed outcome, a removed field and a field that turns required, loses an enum member or changes
  type, as `outcome-narrowed` with the path of what changed. A flow's `receives` schema takes the
  same rule against the live version, since a stored message is never parsed again.
- The check faults an item type's schema that declares a field named `step`, `recipe`, `worker`,
  `type` or `version`, as `reserved-field`.
- A route returns only a flow whose input the item type's fields satisfy. The kit's `Flow` is
  contravariant in its input, so TypeScript refuses a route to a flow that needs a field the item
  type lacks, as TS2322. For an item type with a constant `flow`, `checkDeployment` also compares the
  flow's input with the item type's schema as JSON Schema, and faults a mismatch as
  `route-mismatch`. It runs no route, so for a `route` the compiler's check and the parse at filing
  are the checks.
- A route is pure: it reads only its argument, and returns the same flow for the same item. It runs
  in the evaluator, under the rules for a flow in [versions](./versions.md).
- `no-pool` faults a flow's handle that no pool can take, judged on `step`, `recipe`, `worker` and
  `type` alone, for each item type that routes to the flow.
- A pool's `order` is pure: it reads only its `run` argument, and returns the same key for the same
  run. It runs in the evaluator, under the rules for a flow in
  [versions](./versions.md).
- The stored version names each matched object by its name, so a limit and a pool cross the API as
  data.
- `checkDeployment` checks declarations only: it runs no flow. It returns every fault at once, and
  never throws.
- A deployment bundle that imports a plug-in's `/server` entry or an adapter package is the fault
  `imports-server-package`. Server code reaches the server by publish and server deploy only.
- A plug-in's declaration entry imports only the kit, zod, and the declaration entry of a worker
  plug-in it builds on, such as `@boxxy/worker-process`. Its `/server` entry is the only place its
  workers' code lives.
- The server's `fn` worker starts the recipe's function when dispatch calls `start`, answers `read`
  with `going` until it settles, aborts the signal on `stop`, and parses the returned value with
  the step's outcome schema.
- A recipe whose function no plug-in in the server install hosts is the check's `unknown-function`
  fault.
- A function's `run` may run twice for one attempt after a server restart, so it is safe to
  run again.
- The server's load, `boxxy check` and the plan each run `checkDeployment`. A deployment that one
  refuses runs in none.

## Decisions

- **Definitions are TypeScript.** A flow is a function, so the path from one step's output to the
  next step's input is ordinary code, checked by the compiler.
- **The words are step, recipe, item type, route, flow, source, limit, pool, report, reporter and
  message.** A step is the published contract and a recipe is one way to run it, so a new prompt,
  another agent harness and a try are each another recipe for the same step. An item's sort of work
  is its item type, named for what it is, so no concept is called a kind.
- **A step's contract only grows** once a version with it is live. A change of meaning takes a new
  step name, which is the step's next major version.
- **Caps, timeouts and retries are fields of low-level pieces,** a recipe and a limit, so a later
  need composes them and adds no concept.
- **A recipe runs a function through the generic `fn` worker, given the function's declaration.**
  Every recipe's `worker` then names a sort of worker, and the types still tie the recipe's step and settings
  to the function. The option turned down is a function step that a flow binds without a
  recipe.
- **A recipe runs a process through the generic `proc` worker, given the process's declaration,**
  the same way it runs a function through `fn`. The kit owns both handles, and `@boxxy/worker-process`
  only hosts the command. The option turned down is a process worker bound to one step, which named
  the step twice: on the worker and on the recipe.
- **An item type is a name, a schema and a route; a flow has its own input schema, recipes and
  reporters.** Which flow runs an item is its own decision, so a split between two flows for an
  experiment is a route and needs no other mechanism. A flow's input is a subset of each item type
  that routes to it, so a field only a pool or a limit reads, such as `urgent`, stays out of the
  flow. Two options were turned down: an item type that binds one flow with its recipes and
  reporters, which made the flow the item type's and needed a second call to avoid a circular
  type; and item types declared on the flow, which ties every item type to one flow for good.
- **A pool's order is a sort key the deployment writes, and urgency is a field of the owner's item
  type.** boxxy then holds no meaning of its own for "urgent" or "deferred": a person edits the
  item, and the pool's `takes` or `order` reads the field. Limits and pools match by kit objects,
  so a misspelt match fails the type check. The option turned down is named planning signals, such
  as `expedited` and `oldest`, with expedite and defer as levers.

## Designer's calls and assumptions

- **Attempts, the `again` outcomes and the timeout sit on the recipe.** They belong to how a step is
  run, and a flow then holds no retry code. The option turned down is an option on each `start`.
- **A plug-in has a declaration entry and a `/server` entry.** The deployment bundle then holds no
  network or credential code. The option turned down is one entry, which would pull a worker's
  outside libraries into a bundle that runs with no network.
- **A source has two triggers, a schedule and an event.** A flow files items from a step's output
  itself, so no third trigger exists for that.
- **The check faults a source that names no item type.** A flow's filings are checked at
  evaluation, since their item type can come from a step's output; [flows](./flows.md) says why.

## Builder decides

- The names of internal functions and files, the split of types across files, and fault wording.
- The type helpers behind `AnyStep` and the others, so long as a concrete declaration fits its form.
- Whether `extendStep` takes functions of the base schema or schemas to merge.

## Out of scope

- The flow, its handles and its verdicts: [flows](./flows.md).
- A flow's reports and messages, and a reporter's port: [reports and messages](./messages.md).
- How the engine evaluates a flow and stores what it asked for: [the engine](./engine.md).
- How a wanted run gets a seat and a worker, and the field bag: [dispatch](./dispatch.md).
- The workers and plug-in boxxy ships, and how a server install loads them:
  [plug-ins](./plugins.md).
