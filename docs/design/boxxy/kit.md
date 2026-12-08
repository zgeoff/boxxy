# The kit

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md)

Write a deployment and a plug-in with the kit, `@boxxy/kit`: a set of `define*` functions that
return plain typed data, and one check that returns every fault in a deployment's declarations. The
core knows steps, runs, items, limits and workers by name. Everything about one kind of work, such
as what a review returns, lives in a declaration made with the kit. [Flows](./flows.md) owns the
flow, the one declaration that is a function.

## Shape

```mermaid
flowchart LR
  plugin[plug-in] -->|"steps, workers"| deployment
  deployment -->|"recipes, flows, kinds, sources, limits, pools"| check[checkDeployment]
  check -->|"checked deployment"| engine
  plugin -->|"/server entry"| server[server install]
  server -->|"hosts workers"| dispatch
```

## Contracts

### A step

A step is a published contract: a name, an input, and one output schema per outcome. It leaves out
who runs it. The examples in this doc use two invented steps, `draft` and `check`. A deployment
declares the steps its agents run. A plug-in declares the step each of its function workers serves,
such as the `merge` step of [`@boxxy/github`](./plugins.md#github).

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

A plug-in can write a worker as one async function from a step's input to one of its outcomes. The
kit turns the declaration and the function into the port [dispatch](./dispatch.md) calls, and the
server hosts it. A function worker can't ask a question or continue a run, and it serves one step.

```ts
// a plug-in's declaration entry, which a deployment imports
export const lengthCheck = defineFunctionWorker({
  name: 'length-check',
  step: check,
  settings: z.object({ maxWords: z.number() }),
  effects: 'read',
});

// the plug-in's `/server` entry, which only a server install imports
export const lengthCheckPort = hostFunction(lengthCheck, async (input, { settings }) => {
  const words = input.text.split(/\s+/).length;
  return words <= settings.maxWords
    ? { outcome: 'passed', value: {} }
    : { outcome: 'changes-requested', value: { findings: [`${words} words`] } };
});
```

[`@boxxy/github`](./plugins.md#github) is a function worker that writes.

```ts
// @boxxy/kit
declare function defineFunctionWorker<S extends AnyStep, Settings extends z.ZodObject>(worker: {
  name: string;
  step: S; // the one step this worker serves
  settings: Settings; // what a recipe sets
  effects?: 'read' | 'write'; // `write` when left out
}): FunctionWorker<S, Settings>; // a Worker that cannot continue a run or ask a question

// @boxxy/kit/server
declare function hostFunction<S extends AnyStep, Settings extends z.ZodObject>(
  worker: FunctionWorker<S, Settings>,
  run: (input: z.output<S['input']>, context: FunctionContext<Settings>) => Promise<StepResult<S>>,
): WorkerPort; // WorkerPort: dispatch

interface FunctionContext<Settings extends z.ZodObject> {
  readonly settings: z.output<Settings>; // the recipe's settings
  readonly signal: AbortSignal; // aborted by `stop`, and when the recipe's timeout passes
  readonly attemptId: string;
  readonly draft: boolean; // the item runs on a draft
}
```

### A kind and a source

A kind names a sort of work. It picks the flow, and the recipe for each of the flow's steps, by
handle name. A source files items from outside any flow: on a schedule, or on an event that a
plug-in delivers. Its `file` function returns the filings, such as one item of kind `article` each
Monday.

```ts
// the deployment
export const weekly = defineSource({
  name: 'weekly-article',
  on: schedule('0 9 * * 1', { timezone: 'Europe/London' }),
  file: ({ firedAt }) => [
    { key: `article/${firedAt.slice(0, 10)}`, kind: 'article', title: 'This week', fields: { brief: '' } },
  ],
});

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

A plug-in publishes two entries. A deployment imports the declaration entry, which holds the
plug-in's steps, workers, recipes, flows and kinds. A server install imports the `/server` entry,
which holds the code that runs each worker. A change to a worker's code reaches the server when its
package is published and the server is deployed, never when a deployment commit merges.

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
- A kind that binds a recipe to the wrong step fails the type check.
- `extendStep` may add an optional field to an input, add an optional field to an outcome, and add
  an outcome. It removes and narrows nothing.
- Against the live version, a step may add an outcome, and add an optional outcome field. The check
  faults a new field that is required or has a default, as `outcome-field-required`. It faults a
  removed outcome, a removed field and a field that turns required, loses an enum member or changes
  type, as `outcome-narrowed` with the path of what changed.
- The check faults a flow's `item` schema that declares a field named `step`, `recipe`, `worker`,
  `kind` or `version`, as `reserved-field`.
- `no-pool` faults a kind's handle that no pool can take, judged on `step`, `recipe`, `worker` and
  `kind` alone.
- `checkDeployment` checks declarations only: it runs no flow. It returns every fault at once, and
  never throws.
- A deployment bundle that imports a plug-in's `/server` entry or an adapter package is the fault
  `imports-server-package`. Server code reaches the server by publish and server deploy only.
- A plug-in's declaration entry imports only the kit and zod. Its `/server` entry is the only place
  its workers' code lives.
- `hostFunction` starts `run` when dispatch calls `start`, answers `read` with `going` until `run`
  settles, aborts the signal on `stop`, and parses the returned value with the step's outcome
  schema.
- A function worker's `run` may run twice for one attempt after a server restart, so it is safe to
  run again.
- The server's load, `boxxy check` and the plan each run `checkDeployment`. A deployment that one
  refuses runs in none.

## Decisions

- **Definitions are TypeScript.** A flow is a function, so the path from one step's output to the
  next step's input is ordinary code, checked by the compiler.
- **The words are step, recipe, kind, flow, source, limit and pool.** A step is the published
  contract and a recipe is one way to run it, so a new prompt, another agent harness and a try are
  each another recipe for the same step.
- **A step's outcomes are add-only** once a version with them is live. A change of meaning takes a
  new step name.

## Designer's calls and assumptions

- **Attempts, the `again` outcomes and the timeout sit on the recipe.** They belong to how a step is
  run, and a flow then holds no retry code. The option turned down is an option on each `start`.
- **The kit exports the `person` worker.** The core hosts it, so no plug-in owns it.
- **A plug-in has a declaration entry and a `/server` entry.** The deployment bundle then holds no
  network or credential code. The option turned down is one entry, which would pull a worker's
  outside libraries into a bundle that runs with no network.
- **A source has two triggers, a schedule and an event.** A flow files items from a step's output
  itself, so no third trigger exists for that.
- **The check faults a source that names no kind.** A flow's filings are checked at evaluation,
  since their kind can come from a step's output; [flows](./flows.md) says why.

## Builder decides

- The names of internal functions and files, the split of types across files, and fault wording.
- The type helpers behind `AnyStep` and the others, so long as a concrete declaration fits its form.
- Whether `extendStep` takes functions of the base schema or schemas to merge.

## Out of scope

- The flow, its handles and its verdicts: [flows](./flows.md).
- How the engine evaluates a flow and stores what it asked for: [the engine](./engine.md).
- How a wanted run gets a seat and a worker, and the field bag: [dispatch](./dispatch.md).
- The workers and plug-in boxxy ships, and how a server install loads them:
  [plug-ins](./plugins.md).
