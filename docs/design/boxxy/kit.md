# The kit

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md)

A deployment and a plug-in are written with the kit, `@boxxy/kit`: a set of `define*` functions
that return plain typed data, and one check that returns every fault in a deployment. The core
knows steps, runs, items, limits and workers by name. Everything about software work, such as what
a review returns, lives in a declaration made with the kit.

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

A step is a published contract: a name, an input, and one output schema per outcome. It says
nothing about who runs it.

```ts
// a plug-in, such as @boxxy/software
export const review = defineStep({
  name: 'review',
  input: z.object({ pullRequest }),
  outcomes: {
    passed: z.object({ head: z.string() }),
    'changes-requested': z.object({ findings: z.array(finding) }),
  },
});
```

```ts
// @boxxy/kit
interface Step<Name extends string, Input extends z.ZodObject, Outcomes extends OutcomeSchemas> {
  readonly name: Name; // unique in a deployment
  readonly input: Input;
  readonly outcomes: Outcomes; // add-only once a version with it is live

  // one value per outcome, for the explorer and for tests; the explorer builds the smallest value
  // the schema accepts for an outcome with none
  readonly examples?: { readonly [O in keyof Outcomes]?: z.input<Outcomes[O]> };
}

type OutcomeSchemas = Readonly<Record<string, z.ZodObject>>;

// what a flow gets back from a run of the step
type StepResult<S extends AnyStep> = {
  [O in keyof S['outcomes']]: { readonly outcome: O; readonly value: z.output<S['outcomes'][O]> };
}[keyof S['outcomes']];
```

A deployment adds a field to a plug-in's step with `extendStep`, under the same name:

```ts
// the deployment: the design writes a test plan, and the build reads it
export const design = extendStep(software.steps.design, {
  outcomes: { designed: (base) => base.extend({ testPlan: z.string().optional() }) },
});

export const build = extendStep(software.steps.build, {
  input: (base) => base.extend({ testPlan: z.string().optional() }),
});
```

### A worker and a recipe

A plug-in declares each kind of worker it can host, with the settings that kind takes. A recipe is
one way to run a step: a worker, its settings, and the rules for a run that fails.

```ts
// a plug-in that hosts agent sessions
export const agentSession = defineWorker({
  name: 'agent-session',
  settings: z.object({ agent: z.string(), model: z.string(), effort: z.string(), prompt: z.string() }),
  can: { continue: true }, // a run can pick up the session of an earlier run
  effects: 'write', // the default; `read` marks a worker that changes nothing outside boxxy
});
```

[Dispatch](./dispatch.md) says what `effects` allows for an item on a draft.

```ts
// the deployment
export const buildBug = defineRecipe(build, {
  name: 'build-bug-v1',
  worker: agentSession,
  settings: { agent: 'boxxy', model: 'claude-opus-5-5', effort: 'medium', prompt: 'prompts/build-bug-v1.md' },
  attempts: 2,
  again: ['abandoned'],
  timeoutMinutes: 180,
});
```

```ts
// @boxxy/kit
interface Recipe<S extends AnyStep, W extends AnyWorker> {
  readonly name: string; // unique in a deployment; a changed recipe takes a new name
  readonly step: S;
  readonly worker: W;
  readonly settings: z.input<W['settings']>;

  // The most runs under one key that end with no kept result: failed, lost, timed out, or ended
  // with an outcome in `again`.
  readonly attempts: number;
  readonly again?: readonly (keyof S['outcomes'])[];

  // null for a worker with no time limit, such as a person
  readonly timeoutMinutes: number | null;
}
```

### A flow

A flow is one function. It gets the item and one handle per step, and it reaches a step only
through its handle. `start` records that the flow wants a run under a key, and returns at once.
Awaiting the result gives the run's result when the history holds one.

```ts
// the deployment
export const buildFlow = defineFlow({
  name: 'build',
  item: softwareFields, // the zod schema of the item's fields
  steps: { design, build, review, verify, merge },

  async run(item, { design, build, review, verify, merge }) {
    let plan: string | null = null;

    if (item.fields.designMode === 'attended') {
      const designed = await design.start('design', { title: item.title, body: item.body });

      if (designed.outcome !== 'designed') {
        return hold('blocked');
      }

      plan = designed.value.plan;
    }

    let findings: Finding[] = [];

    // three send-backs, then the item holds
    for (let round = 1; round <= 4; round += 1) {
      const built = await build.start(
        `build/${round}`,
        { plan, findings },
        { continues: round > 1 ? `build/${round - 1}` : null },
      );

      if (built.outcome !== 'built') {
        return hold('blocked');
      }

      const { pullRequest } = built.value;

      // two runs at once
      const [reviewed, verified] = await Promise.all([
        review.start(`review/${round}`, { pullRequest }),
        verify.start(`verify/${round}`, { pullRequest }),
      ]);

      if (reviewed.outcome === 'passed' && verified.outcome === 'passed') {
        const merged = await merge.start(`merge/${round}`, { pullRequest, head: reviewed.value.head });

        return merged.outcome === 'merged' ? end('merged') : hold(merged.outcome);
      }

      findings = collectFindings(reviewed, verified);
    }

    return hold('rounds used up');
  },
});
```

A handle splits starting from waiting, so a flow can start a run and wait later, never wait, race
two runs, or cancel one:

```ts
const a = build.start('build/a', { plan, findings: [] });
const b = build.start('build/b', { plan: otherPlan, findings: [] });

const winner = await first([a, b]); // → { index: 0, result: { outcome: 'built', value: { … } } }
(winner.index === 0 ? b : a).cancel();

const peeked = a.get(); // → the result, or undefined when the history holds none

void notify.start('notify/started', { title: item.title }); // started and never awaited
```

A flow files another item by its kind and a key. The handle is the same shape: ignored, the filing
is a hand-off, and awaited, it is a sub-flow.

```ts
async run(item, { triage }, { items }) {
  const triaged = await triage.start('triage', { title: item.title, body: item.body });

  if (triaged.outcome === 'split') {
    const parts = triaged.value.parts.map((part, index) =>
      items.file(part.kind, `${item.key}/part-${index + 1}`, { title: part.title, fields: item.fields }),
    );
    await Promise.all(parts); // → [{ reason: 'merged' }, { reason: 'declined' }]

    return end('split');
  }
  // …
}
```

```ts
// @boxxy/kit
interface FlowDeclaration<Fields extends z.ZodObject, Steps extends Readonly<Record<string, AnyStep>>> {
  readonly name: string;
  readonly item: Fields;
  readonly steps: Steps;

  // Pure: no I/O, no clock, no random number. A return of nothing means the item waits on the runs
  // and items the flow started.
  readonly run: (
    item: Item<Fields>,
    steps: { readonly [K in keyof Steps]: StepHandle<Steps[K]> },
    tools: FlowTools,
  ) => Promise<Verdict | void> | Verdict | void;
}

interface Item<Fields extends z.ZodObject> {
  readonly key: string;
  readonly kind: string;
  readonly title: string;
  readonly body: string;
  readonly fields: z.output<Fields>;
}

interface StepHandle<S extends AnyStep> {
  start(key: string, input: z.input<S['input']>, options?: StartOptions): Run<StepResult<S>>;
}

interface StartOptions {
  // the key of an earlier run of the same step whose session this run picks up; the check refuses
  // it for a recipe whose worker cannot continue
  readonly continues?: string | null;

  // added to the bag that limits and pools match on
  readonly fields?: Readonly<Record<string, string>>;
}

// A run or a filed item, as a flow holds it. Awaiting it never rejects: it resolves with the
// result, or stays pending for the rest of the evaluation.
interface Run<Result> extends PromiseLike<Result> {
  readonly key: string;
  get(): Result | undefined;
  state(): 'none' | 'going' | 'done' | 'used-up' | 'cancelled'; // `used-up`: its attempts are spent
  cancel(): void;
}

interface FlowTools {
  readonly items: {
    // `kind` is a kind's name: a flow in a plug-in cannot import the deployment's kinds
    file(kind: string, key: string, filing: { title: string; body?: string; fields: Readonly<Record<string, unknown>> }): Run<{ readonly reason: string }>;
  };
}

type Verdict = { readonly kind: 'hold'; readonly reason: string } | { readonly kind: 'end'; readonly reason: string };

declare function hold(reason: string): Verdict;
declare function end(reason: string): Verdict;

// resolves with the member whose result landed first in the item's history
declare function first<Result>(runs: readonly Run<Result>[]): Promise<{ readonly index: number; readonly result: Result }>;
```

### A kind

A kind names a sort of work. It picks the flow, and the recipe that runs each of the flow's steps.

```ts
// the deployment
export const bug = defineKind({
  name: 'bug',
  flow: buildFlow,
  recipes: { design: designAttended, build: buildBug, review: reviewRun, verify: verifyRun, merge: mergeJob },
});
```

```ts
// @boxxy/kit
interface Kind<F extends AnyFlow> {
  readonly name: string;
  readonly flow: F;

  // one recipe per step of the flow, and each recipe is for that step
  readonly recipes: { readonly [K in keyof F['steps']]: Recipe<F['steps'][K], AnyWorker> };
}
```

### A source

A source files items from outside any flow: on a schedule, or on an event that a plug-in delivers.

```ts
// the deployment
export const dailyAudit = defineSource({
  name: 'daily-audit',
  on: schedule('0 6 * * *', { timezone: 'Europe/London' }),
  file: ({ firedAt }) =>
    repos.map((repo) => ({
      key: `audit/${repo}/${firedAt.slice(0, 10)}`,
      kind: 'audit',
      title: `Audit ${repo}`,
      fields: { repo },
    })),
});
```

```ts
// @boxxy/kit
interface Source<Trigger extends SourceTrigger> {
  readonly name: string;
  readonly on: Trigger;

  // pure: the firing time and the event's payload are arguments
  readonly file: (fired: Fired<Trigger>) => readonly Filing[];
}

type SourceTrigger =
  | { readonly kind: 'schedule'; readonly cron: string; readonly timezone: string }
  | { readonly kind: 'event'; readonly name: string; readonly payload: z.ZodType };

interface Filing {
  readonly key: string; // a filing under a key the store holds files nothing
  readonly kind: string;
  readonly title: string;
  readonly body?: string;
  readonly fields: Readonly<Record<string, unknown>>;
}
```

### Limits and pools

Policy is data. Each run carries a bag of text fields: the item's fields, `step`, `recipe`,
`worker`, `kind`, and the `fields` of its `start`. A limit and a pool match on the bag.

```ts
// @boxxy/kit
type FieldFilter = Readonly<Record<string, string | readonly string[]>>; // a list matches any member

interface Limit {
  readonly name: string;
  readonly max: number; // runs that hold a seat at once
  readonly counts: FieldFilter;
}

interface Pool {
  readonly name: string;
  readonly takes: FieldFilter;
  readonly order: readonly string[]; // names of the planning signals, such as `expedited` and `oldest`
}
```

### A plug-in, a deployment and the check

```ts
// the deployment
export default defineDeployment({
  name: 'main',
  plugins: [software, atc],
  steps: [design, build],
  recipes: [designAttended, buildBug, reviewRun, verifyRun, mergeJob],
  flows: [buildFlow],
  kinds: [bug],
  sources: [dailyAudit],
  limits: [{ name: 'agent-sessions', max: 7, counts: { worker: 'agent-session' } }],
  pools: [
    { name: 'build', takes: { step: 'build' }, order: ['expedited', 'oldest'] },
    { name: 'rest', takes: { worker: 'agent-session' }, order: ['oldest'] },
  ],
});
```

```ts
const checked = checkDeployment({ deployment, live, workers });
// → { ok: true, value: CheckedDeployment }
//   or { ok: false, failure: [{ kind: 'outcome-narrowed', step: 'review', outcome: 'passed', path: 'head' }] }
```

```ts
// @boxxy/kit
interface Plugin {
  readonly name: string;
  readonly steps?: readonly AnyStep[];
  readonly workers?: readonly AnyWorker[];
  readonly recipes?: readonly AnyRecipe[];
  readonly flows?: readonly AnyFlow[];
  readonly kinds?: readonly AnyKind[];
  readonly sources?: readonly AnySource[];

  // the schema of the settings a deployment gives this plug-in
  readonly settings?: z.ZodType;
}

// The deployment's parts go beside its plug-ins' parts. A part with a plug-in part's name is a
// fault, except a step made with `extendStep`, which takes the place of its base.
interface Deployment extends Omit<Plugin, 'workers' | 'settings'> {
  readonly plugins: readonly Plugin[];
  readonly limits: readonly Limit[];
  readonly pools: readonly Pool[];

  // literal values, by plug-in name; the check parses each with the plug-in's schema
  readonly settings?: Readonly<Record<string, unknown>>;

  // the workers that may write for an item on a draft; developing a deployment defines the rule
  readonly tryWorkers?: readonly string[];
}

interface CheckInput {
  readonly deployment: Deployment;

  // the step contracts of the live version, or null for a first deployment
  readonly live: StepContracts | null;

  // the names of the workers the server can host
  readonly workers: readonly string[];
}

declare function checkDeployment(input: CheckInput): Result<CheckedDeployment, readonly Fault[]>;

type Fault =
  | { readonly kind: 'duplicate'; readonly of: 'step' | 'recipe' | 'flow' | 'kind' | 'source' | 'limit' | 'pool' | 'worker'; readonly name: string }
  | { readonly kind: 'outcome-narrowed'; readonly step: string; readonly outcome: string; readonly path: string }
  | { readonly kind: 'extension-narrowed'; readonly step: string; readonly schema: 'input' | 'outcomes'; readonly path: string }
  | { readonly kind: 'unknown-worker'; readonly recipe: string; readonly worker: string }
  | { readonly kind: 'unknown-kind'; readonly usedBy: string; readonly kind_: string }
  | { readonly kind: 'cannot-continue'; readonly flow: string; readonly step: string; readonly recipe: string }
  | { readonly kind: 'unknown-signal'; readonly pool: string; readonly signal: string }
  | { readonly kind: 'invalid-settings'; readonly plugin: string; readonly issues: readonly string[] }
  | { readonly kind: 'no-try-target'; readonly worker: string }
  | { readonly kind: 'run-in-no-pool'; readonly kind_: string; readonly step: string }
  | { readonly kind: 'flow-fault'; readonly flow: string; readonly fault: FlowFault }; // from the explorer
```

## Constraints

- Every `define*` function returns its argument as typed data, and reads no file, clock or
  environment.
- A flow that reads a field a step's outcome lacks, passes an input the step refuses, or binds a
  recipe to the wrong step fails the type check.
- A flow has no way to reach a step outside its `steps`.
- A key names one run of one step in one item. When one evaluation starts the same key for two
  steps, the evaluation is a fault and the item holds.
- `start` under a key the history already holds a result for starts nothing, and its handle
  resolves with that result.
- A run is matched to a flow by its key alone. The order of the history matters only to `first`.
- A history entry under a key the flow never starts changes nothing.
- `await` of a handle never throws and never rejects. A run with no result stays pending.
- `cancel` of a run that has a result, or of a key never started, changes nothing.
- When an item ends, each of its runs still going is cancelled. An item it filed carries on.
- A `Filing` under a key the store holds files nothing, from a source or from a flow.
- An awaited filed item resolves when that item ends, with its end reason. It stays pending while
  that item holds.
- `extendStep` may add an optional field to an input, add a field to an outcome, and add an
  outcome. It may remove or narrow nothing.
- Against the live version, a step may add a field to an outcome and add an outcome. The check
  refuses a removed outcome, a removed field and a narrowed field.
- `checkDeployment` returns every fault at once, and never throws.
- Every entry point runs `checkDeployment`: the server's load, the build, the plan and the testing
  package. A deployment that one refuses runs in none.

## Decisions

- **Definitions are TypeScript.** A flow is a function, so the path from one step's output to the
  next step's input is ordinary code, checked by the compiler.
- **The words are step, recipe, kind, flow, source, limit and pool.** A step is the published
  contract and a recipe is one way to run it, so a new prompt, another agent harness and a try are
  each another recipe for the same step.
- **A flow asks for a set of things, each against a key.** It can run steps in sequence, in
  parallel, start one and wait later, never wait, race two, cancel one, and file another item. A
  later need, such as a message to a running step, is one more thing a handle can ask for.
- **A run belongs to its item,** and work meant to outlive an item is filed as its own item, with
  its own history and its own cost.
- **Cancel is always explicit.** A run that a changed flow no longer starts runs to its end.
- **A step's outcomes are add-only** once a version with them is live. A change of meaning takes a
  new step name.

## Designer's calls and assumptions

- **One function shape serves both ways of writing a flow.** An author awaits a handle to write
  top to bottom, or reads `get()` and `state()` to write a function of the history. A second
  `define*` function for the second way would be a second contract to keep in step.
- **Attempts, the `again` outcomes and the timeout sit on the recipe.** They belong to how a step
  is run, and a flow then holds no retry code. The option turned down is an option on each `start`.
- **A flow files an item by the kind's name.** A flow in a plug-in cannot import a deployment's
  kinds. The check faults a name no kind has.
- **A source has two triggers, a schedule and an event.** A flow files items from a step's output
  itself, so no third trigger exists for that.
- **`first` reads the order results landed in the history.** `Promise.race` over two handles that
  both hold results would pick by position in the array.
- **Assumes a handle can be both awaited and hold methods.** The repo's lint rule against an
  object with a `then` method flags it. The builder allows the rule for the handle alone, with the
  reason, or returns a real promise with the methods added.

## Builder decides

- The names of internal functions and files, and how the kit's types are split across files.
- The wording of each fault.
- Whether `extendStep` takes functions of the base schema or schemas to merge.
- The type helpers behind `AnyStep`, `AnyRecipe` and the others, provided a concrete declaration
  is accepted wherever its `Any` form is asked for.

## Out of scope

- How the engine evaluates a flow, stores what it asked for, and explores its paths:
  [the engine](./engine.md).
- How a wanted run gets a seat and a worker: [dispatch](./dispatch.md).
- The first plug-ins: [the software plug-in](./software.md).
