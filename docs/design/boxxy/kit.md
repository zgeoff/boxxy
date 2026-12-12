# The kit

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md)

Write a deployment and a plug-in with the kit, `@boxxy/kit`: a set of `define*` functions that
return plain typed data, and one check that returns each fault in a deployment's declarations that
it can judge without a server install. The core knows steps, runs, items, limits and workers by name. Everything about one sort of work, such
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

Steps, `extendStep`, workers, recipes, functions, processes, flows, item types, sources, limits,
pools, the plug-in and the deployment are built: read
[the kit](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/kit.md) and the kit's code. The examples in this doc use two invented
steps, `draft` and `check`, and the recipes and the function below.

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
```

An extended step takes the place of its base everywhere in the core, in a plug-in's own flows too:
the engine parses a start with the `step` of the recipe bound to its handle.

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
    skills: [],
  },
  attempts: 2,
  again: ['abandoned'],
  timeoutMinutes: 180,
});
```

The version stores what each `deploymentFile()` setting names, and the start hands it to the
worker. [Dispatch](./dispatch.md) says what a worker's `write` effects mean for an item on a draft.

### A function

A plug-in can write a step's work as one async function from the step's input to one of its
outcomes. The kit's generic worker `fn` runs every function, and the server hosts it. A recipe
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

[`@boxxy/github`](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/github-plugin.md) is a function that writes.

A process has the same shape: `defineProcess` declares its handle, a recipe writes
`worker: proc(handle)`, and a plug-in hosts the command through
[`hostProcess`](./plugins.md#worker-process). Both handles live in the kit, so a deployment declares
every step's worker from one package.

### An item type and a source

Item types, routes, `hashKey`, sources and filings are built: read
[the kit](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/kit.md#item-types-and-routes) and the kit's code. Filing, sources,
limits and pools read an item's fields through its item type's schema, and the chosen flow parses
them with its own `input`, so the flow sees only the fields it declares. The examples in this doc
use the source and the item types below.

```ts
// the deployment
export const weekly = defineSource({
  name: 'weekly-article',
  on: schedule('0 9 * * 1', { timezone: 'Europe/London' }),
  file: ({ at }) => [
    { key: `article/${at.slice(0, 10)}`, type: 'article', title: 'This week', fields: { brief: '' } },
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
```

### Types read back from the kit

The types read back from the kit are built: read
[the kit](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/kit.md#types-read-back-from-a-declaration).

### Limits and pools

Limits and pools are built: read [the kit](../../architecture/work/scheduling.md#scheduling) and the
kit's code. A run's urgency is a field of the owner's item type, such as `urgent`, which a person
sets by editing the item. The examples in this doc use the limit and the pool below.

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
```

### A plug-in, a deployment and the check

The plug-in, the deployment and the check are built: read
[the kit](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/kit.md#the-check) and the kit's code. A plug-in publishes two entries.
A deployment imports the declaration entry, which holds the plug-in's steps, workers, functions,
processes, reporters, recipes, flows and item types. A server install imports the `/server` entry,
which holds the code that runs each worker, function, process and reporter. A change to a worker's
code reaches the server when its package is published and the server is deployed, never when a
deployment commit merges.

With the kit's helpers, the server's put adds two faults that only a server install can judge. Read
[the put](../../architecture/deployment/versions.md#admission-and-live-contracts) for `recipe-refused`, which is built. The put
passes each module of the bundle that is a plug-in's `/server` entry or an adapter package to
`buildServerImportFaults`, which faults it as `imports-server-package`.

## Constraints

- When the server was down past one or more of a schedule's fire times, the schedule fires once,
  for the most recent missed time. A source keys its filings by the fire time, so a repeated fire
  files nothing.
- A route is pure: it reads only its argument, and returns the same flow for the same item. It runs
  in the evaluator, under the rules for a flow in [versions](./versions.md).
- A pool's `order` is pure: it reads only its `run` argument, and returns the same key for the same
  run. It runs in the evaluator, under the rules for a flow in
  [versions](./versions.md).
- The stored version names each matched object by its name, so a limit and a pool cross the API as
  data.
- A deployment bundle that imports a plug-in's `/server` entry or an adapter package is the fault
  `imports-server-package`. Server code reaches the server by publish and server deploy only.
- A plug-in's declaration entry imports only the kit, zod, and the declaration entry of a worker
  plug-in it builds on, such as `@boxxy/worker-process`. Its `/server` entry is the only place its
  workers' code lives.
- The server's `fn` worker starts the recipe's function when dispatch calls `start`, answers `read`
  with `going` until it settles, aborts the signal on `stop`, and parses the returned value with
  the step's outcome schema.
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

## Accepted risks

- A source that names an unknown item type faults when it first files, not at check time.
- [The check's](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/kit.md#the-check) only-grows comparison fails closed, so a
  looser pattern, or a change to a keyword it doesn't model, faults as narrowed even when the new
  schema takes every old value. The author sees the fault, and keeps the old schema or takes a new
  step name.

## Builder decides

- The names of internal functions and files, the split of types across files, and fault wording.
- The type helpers behind `AnyStep` and the others, so long as a concrete declaration fits its form.

## Out of scope

- The flow, its handles and its verdicts: [flows](./flows.md).
- A flow's reports and messages, and a reporter's port: [reports and messages](./messages.md).
- How the engine evaluates a flow and stores what it asked for: [the engine](./engine.md).
- How a wanted run gets a seat and a worker, and the field bag: [dispatch](./dispatch.md).
- The workers and plug-in boxxy ships, and how a server install loads them:
  [plug-ins](./plugins.md).
