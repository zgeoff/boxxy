# Plug-ins and the server install

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md),
  [0019](../../decisions/0019-credential-scope-in-server-config.md),
  [0021](../../decisions/0021-server-middleware-names-and-checks-callers.md)

A plug-in gives the server workers: what runs a step out in the world. boxxy's repo ships two worker
plug-ins with next to no opinion, `worker-agent-sdk` for agent sessions and `worker-process` for
commands, and `@boxxy/github`, a plug-in with one function that merges pull requests. A
plug-in author reads this doc to write one, with `@boxxy/github` as the worked example of a
function. An owner's server install composes `@boxxy/server` with the plug-ins and adapters
it picks. [What lives where](./README.md#what-lives-where) says which repo holds each part.

## Shape

```mermaid
flowchart LR
  install[server install] -->|"startServer(parts)"| server["@boxxy/server"]
  server --> dispatch
  dispatch -->|"WorkerPort"| sdk[worker-agent-sdk]
  dispatch -->|"WorkerPort"| process[worker-process]
  dispatch -->|"WorkerPort"| fn["fn: the functions"]
  sdk -->|"query()"| agent[Claude Code child process]
  process --> command[a command in a worktree]
  fn --> gh[GitHub]
```

## Contracts

### The server install

`@boxxy/server` is a library. A server install calls its start function once, with every part it
picks. The default entry in boxxy's repo passes only boxxy's own parts.

```ts
// the owner's server install
import { startServer } from '@boxxy/server';
import { sqliteStore, bunBundler, tokenAuth, jsonlSink } from '@boxxy/server/adapters';
import { onlyOwnerSends } from './middleware'; // the owner's own, an invented example
import { workerAgentSdk } from '@boxxy/worker-agent-sdk/server';
import { github } from '@boxxy/github/server';
import { reporterJsonl } from '@boxxy/reporter-jsonl/server';

const server = await startServer({
  config, // the server's configuration, parsed at start-up
  store: sqliteStore({ path: '/var/lib/boxxy/boxxy.db' }),
  bundler: bunBundler(),
  middleware: [tokenAuth({ tokens: config.callerTokens }), onlyOwnerSends], // run in this order
  plugins: [workerAgentSdk(config.agentSdk), github(config.github), reporterJsonl(config.reporterJsonl)],
  sinks: [jsonlSink(config.jsonlSink)], // with none, the facts stay in the outbox
});
// → { url: 'http://127.0.0.1:7410', stop: [Function] }
//   or throws at start-up, naming each part that refused its configuration
```

```ts
// @boxxy/server
declare function startServer(parts: ServerParts): Promise<RunningServer>;

interface ServerParts {
  readonly config: ServerConfig;
  readonly store: Store; // dispatch owns the tables
  readonly bundler: Bundler; // the model lib's port
  readonly middleware: readonly Middleware[]; // at least one; each call runs through them in order
  readonly plugins: readonly ServerPlugin[];
  readonly sinks: readonly FactSink[]; // the record's port
}

// what a plug-in's `/server` entry returns; the kit's `Plugin` is what a deployment imports
interface ServerPlugin {
  readonly plugin: Plugin; // the declaration: its workers, functions, processes, reporters and their steps
  readonly hosts: Readonly<Record<string, WorkerPort>>; // one per worker name, as dispatch defines
  readonly functions: Readonly<Record<string, FunctionBody>>; // one per function name; `fn` runs them
  readonly processes?: Readonly<Record<string, ProcessBody>>; // one per process name; `proc` runs them
  // one per reporter name, as reports and messages defines
  readonly reporters?: Readonly<Record<string, ReporterPort>>;
  // one per event a source can wait on; the server starts each feed at start-up
  readonly feeds?: Readonly<Record<string, Feed>>;
  // Called for each recipe that names one of this plug-in's workers when a version is put; a reason
  // fails the put with the kit's `recipe-refused` fault.
  refuseRecipe?(recipe: { step: string; worker: string; settings: unknown }): string | null;
}

interface Feed {
  // Delivers each event to every source on this event name. `deliver` resolves once the filings
  // commit; a filing under a key the store holds files nothing.
  start(deliver: (payload: unknown) => Promise<void>): { stop(): Promise<void> };
}

interface RunningServer {
  readonly url: string;
  stop(): Promise<void>; // stops claiming, waits for the transactions in flight, then exits
}
```

### Middleware

Every call to the server, from the CLI, the MCP endpoint or the public door, runs through the server
install's middleware, in the order the install lists it. A middleware names the caller, refuses a
call, or acts on the answer. boxxy has no idea of a person or a permission of its own: the
middleware decides who a caller is and what it may do.

```ts
// the owner's server install: a middleware that lets only the owner send a go-ahead
export const onlyOwnerSends: Middleware = async (call, next) => {
  if (call.name === 'item.send' && call.caller !== 'owner') {
    return { kind: 'refused', reason: 'only the owner sends messages' };
  }
  return next();
};
// → a lead agent's `item.send` answers the declared error `call_refused` with that reason, and the
//   record gains a `call.refused` fact
```

```ts
// @boxxy/server
type Middleware = (call: Call, next: () => Promise<Answer>) => Promise<Answer>;

interface Call {
  readonly name: string; // the contract's procedure, such as `item.send`
  readonly effect: 'read' | 'write'; // from the contract: `write` for every call that changes state
  readonly target: CallTarget; // what the call names, so a rule can match on it
  readonly input: unknown; // the call's input, already parsed by the contract
  readonly request: Request; // the HTTP request, headers included, for authentication
  // Unset until an authentication middleware sets it. It becomes `by` on every fact the call
  // writes, such as `message.received`, and `filedBy.who` on `item.filed`.
  caller?: string;
  // Makes ordinary calls to this server, which run through the whole chain themselves. `boxxy`
  // calls as this call's `caller`; `as(name)` calls as any caller the middleware names, such as
  // its own, and that name becomes `by` on what those calls write.
  readonly boxxy: Client; // the client the contract generates, the CLI's own
  as(caller: string): Client;
}

interface CallTarget {
  readonly item?: string; // the item's key
  readonly itemType?: string;
  readonly run?: string; // the run's key
}

type Answer =
  | { readonly kind: 'ok'; readonly value: unknown }
  | { readonly kind: 'error'; readonly code: string; readonly message: string } // a declared error
  | { readonly kind: 'refused'; readonly reason: string };
```

- `auth-token` and `auth-oauth` are middleware: each sets `caller` from a token it recognises, and
  passes on a call whose token it doesn't. `auth-token` maps each token in the server install's
  configuration to a caller name, one per caller, each agent included. `auth-oauth` refuses a
  `write` call made with a token that holds only `read`.
- A plug-in ships middleware from its `/server` entry, and the server install places it in the
  list. A deployment ships none, so the middleware is the same for live and for every draft.
- An authentication middleware leaves a call whose `caller` is already set as it is, so a call made
  through `call.boxxy` or `call.as(name)` keeps the caller its middleware chose. The server
  install's author is trusted: middleware may act as any caller.
- Middleware reads and writes boxxy only through `call.boxxy`, never the store.

### Writing a plug-in

Write a plug-in with [the kit](./kit.md#a-function): its two entries, `defineFunction` and
`hostFunction`. boxxy's own plug-ins follow the same rules, and `@boxxy/github` below is the worked
example of a function.

A plug-in that delivers events from an outside feed to a
[source](./kit.md#an-item-type-and-a-source) keeps a saved position in that feed, saves it only
after `deliver` resolves, and after a restart reads on from it, so it misses no event. When the
feed can't serve the events since the saved position, the plug-in reports the gap, with the two
positions, in the runner's status, and never skips it quietly. A source's filing keys make a
repeated event file nothing.

### worker-agent-sdk

`worker-agent-sdk` runs each agent attempt through the Claude Agent SDK, which spawns the Claude
Code binary as a child process in a fresh git worktree.

```ts
// @boxxy/worker-agent-sdk
export const agentSession = defineWorker({
  name: 'agent-session',
  settings: z.object({
    agent: z.string(), // an entry in the server install's configuration, which gives the environment
    model: z.string(),
    effort: z.enum(['low', 'medium', 'high', 'max']),
    prompt: deploymentFile(), // its template reads the run's input
    tools: z.array(z.string()), // the run's whole tool inventory, within the agent entry's
    skills: z.array(z.string()), // skill names from the pinned skills source
  }),
  can: { continue: true },
  effects: 'write',
});

// the deployment's settings for the plug-in, by plug-in name
{ 'worker-agent-sdk': { skills: { source: 'acme/skills', ref: '<commit>' } } }
```

```ts
// the server install's configuration for worker-agent-sdk
{
  root: '/var/lib/boxxy/work', // mirrors and worktrees live here
  agents: {
    // the whole environment of each agent's process
    boxxy: {
      env: { GITHUB_TOKEN: { secret: 'github-boxxy' }, ANTHROPIC_API_KEY: { secret: 'anthropic' } },
      tools: ['Read', 'Edit', 'Write', 'Bash', 'Grep', 'Glob'], // the most a recipe may give it
      permissionMode: 'dontAsk', // the default; atc's names
    },
    // an agent whose entry holds a credential lists the steps, and optionally the repos, it may run
    'live-check': {
      env: { PROD_TOKEN: { secret: 'prod-widgets' } },
      tools: ['Read', 'Bash'],
      steps: ['verify'],
      repos: ['acme/widgets'],
    },
  },
  requireListed: ['review'], // each recipe for these steps must name an agent listed for the step
  tryAgent: 'boxxy-try', // the agent every attempt on a draft runs as
}
```

| Port call | What `worker-agent-sdk` does                                                              |
| --------- | ----------------------------------------------------------------------------------------- |
| `start`   | adds a worktree at the start commit and calls `query()` with the options below            |
| `read`    | `going` while the query runs; on its result, `done` or `failed`                           |
| `stop`    | aborts the query through its abort controller; the worktree stays                         |
| `forget`  | removes the attempt's worktree                                                            |

The options of each `query()`:

- `cwd` is the worktree, and `model`, `effort` and the tools come from the recipe's settings.
- `tools`, always passed, is the recipe's `tools`, so the agent has no other tool; the SDK's default
  inventory is wide. `tools` means the agent's whole inventory, as atc's `tools` does, on both
  agent workers. `allowedTools` is the same list, so each listed tool runs without a prompt.
- `permissionMode` is the agent entry's, `dontAsk` by default, so a call that would still prompt is
  refused. Calls that need no approval, such as file reads and read-only shell commands, still run,
  so the agent's reach on disk is what its host allows: the host must keep each agent's process to
  its worktree and the mirrors.
- `plugins` holds one local plug-in folder that the worker builds beside the worktree. Its `skills`
  folder holds each skill the recipe names, copied from the skills source at the deployment's pin,
  which the worker keeps checked out under `root`, since a skill folder is not a Claude plug-in. The
  prompt comes from the start's `files`.
- `env` is the agent entry's environment and nothing else. The SDK's `env` replaces the child's
  environment, so nothing of the server's reaches the agent.
- `outputFormat: { type: 'json_schema', schema: outcomes }`, with the request's
  [`outcomes`](./dispatch.md#the-worker-port) unchanged. `read` takes `structured_output.result`,
  and the SDK re-prompts on a value that misses the schema.
- The tools never include the built-in `AskUserQuestion`, so the agent never waits on a person
  mid-run. A step that needs a person declares an outcome for it.
- `resume: <session id>` for `continues`.

`read` maps the result's `modelUsage`, never `usage`, which leaves out subagents, to
[the record's usage](./facts.md#what-a-fact-names). A resumed session's totals cover every earlier
query, an aborted one included, so `read` reports this result's totals less those the continued
attempt recorded. The result's `total_cost_usd`, less the continued attempt's, is the usage's cost,
with the basis `list-price`, since Claude Code prices tokens from its own table. A `success` result
with `is_error: true` fails the attempt as an agent error, unless its message says the account hit
its usage limit: then `read` answers the `usage-limit` reading, and the attempt is returned.
`read` reports no `touched`: an agent's outcome names a pull request by repo and number, never by
GitHub's id. The `recorded` bag holds `repo`, `startCommit`, `sessionId` and the `modelUsage`
totals. `RanWith.inputs` names the prompt's content hash and the skills source at its pin. The repo comes from the run's field bag; a run with no `repo` runs in an empty folder.

### worker-process

`worker-process` runs one command in a fresh worktree, then turns what the command left into the
step's outcome. A test suite, a linter and a review tool with a CLI are examples. A process takes the
shape of a [function](./kit.md#a-step): a plug-in for the tool declares a typed handle, a recipe runs
it through the one generic `proc` worker, and the plug-in's `/server` entry gives the command and its
parsing, so both stay with the tool's owner.

```ts
// a plug-in's declaration entry: a typed handle with no body
export const lintCheck = defineProcess({ name: 'lint', step: check, settings: z.object({}), effects: 'read' });

// the deployment
export const lintV1 = defineRecipe(check, { name: 'lint-v1', worker: proc(lintCheck), settings: {}, attempts: 1 });

// the plug-in's `/server` entry
export const lintBody = hostProcess(lintCheck, {
  command: () => ['bun', 'run', 'lint'],
  env: () => ({ PATH: '/usr/bin:/bin' }),
  outcome: async (input, context, folder, exit) => ({
    result: exit.code === 0 ? { outcome: 'passed', value: {} } : { outcome: 'changes-requested', value: { findings: [exit.stdout] } },
  }),
});
```

```ts
// @boxxy/worker-process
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

// @boxxy/worker-process/server
declare function hostProcess<S extends AnyStep, Settings extends z.ZodObject>(
  handle: ProcessHandle<S, Settings>,
  // `context` is a function's: the recipe's settings, the attempt id, and the try target
  run: {
    command(input: z.output<S['input']>, context: FunctionContext<Settings>): readonly string[]; // argv
    // the whole environment, nothing of the server's
    env(input: z.output<S['input']>, context: FunctionContext<Settings>): Readonly<Record<string, string>>;
    // `usage` is the attempt's, such as a model the command called; `unavailable` when left out
    outcome(
      input: z.output<S['input']>,
      context: FunctionContext<Settings>,
      folder: string,
      exit: { code: number; stdout: string; stderr: string },
    ): Promise<{ result: StepResult<S>; usage?: Usage }>;
  },
): ProcessBody; // the server's `proc` worker runs it
```

[The kit](./kit.md#a-function) owns `FunctionContext`, and [the facts](./facts.md) own `Usage`.
The command never continues. `stop` kills it, and aborts the context's `signal`. A recipe whose process no plug-in in the server
install hosts is the check's `unknown-process` fault.

### github

`@boxxy/github` is boxxy's reference plug-in: one step, `merge`, served by one function over a
small GitHub port. It carries no rule about when to merge. The deployment's flow decides
which checks and heads must hold. A flow that waits for a person's go-ahead sends a report, awaits
the message that answers it, and puts the head the person saw in `heads`, as
[reports and messages](./messages.md) shows.

```ts
// @boxxy/github
const pullRequest = z.object({ repo: z.string(), number: z.number().int() });

export const merge = defineStep({
  name: 'merge',
  input: z.object({
    pullRequest,
    heads: z.array(z.string()).min(1), // every head the flow requires; each must be the current one
    checks: z.array(z.string()), // required beside the base branch's own required checks
  }),
  outcomes: {
    merged: z.object({ commit: z.string() }),
    repair: z.object({ cause: z.enum(['conflict', 'checks-red']), failed: z.array(z.string()) }),
    stale: z.object({ head: z.string() }), // the current head is not every head in `heads`
    closed: z.object({}),
    stalled: z.object({ pending: z.array(z.string()) }), // a required check stayed pending
    refused: z.object({ reason: z.string() }), // GitHub refused a clean, green head
    blocked: z.object({ reason: z.string() }), // a repo the job may not write to
  },
});

export const mergeJob = defineFunction({
  name: 'merge-job',
  step: merge,
  settings: z.object({ method: z.enum(['merge', 'squash', 'rebase']) }),
});
```

```ts
// @boxxy/github/server
export function github(config: GithubConfig): ServerPlugin {
  const live = githubPort(config.app); // the App's installation token
  const scratch = githubPort(config.scratchToken); // reaches the scratch repos alone
  return {
    plugin: githubPlugin,
    hosts: {},
    functions: {
      'merge-job': hostFunction(mergeJob, (input, context) =>
        mergeIfGreen(context.tryTarget === null ? live : scratch, input, context)),
    },
  };
}

// inside @boxxy/github. Adapters: GitHub, and an in-memory fake for its tests.
interface GithubPort {
  readPullRequest(ref: PullRequestRef): Promise<PullRequestReading | Unreadable>;
  merge(request: MergeRequest): Promise<MergeAnswer>; // the ref, the head, the method, the title
}

// the server install's configuration for @boxxy/github
{
  app: { id: 1234, key: { secret: 'github-app-key' } },
  repos: ['acme/widgets'], // the repos the merge job may write to
  scratch: { 'acme/widgets': 'acme/widgets-scratch' }, // the try target: real repo to scratch repo
  scratchToken: { secret: 'github-scratch' },
}
```

### sink-jsonl and reporter-jsonl

`@boxxy/sink-jsonl` is boxxy's built-in fact sink, and `@boxxy/reporter-jsonl` its built-in
reporter. Each appends one JSON line to a file, so boxxy runs a deployment end to end with nothing
outside it, and an agent reads the record from a file.

```ts
// @boxxy/sink-jsonl, an adapter that @boxxy/server/adapters exports
export function jsonlSink(config: { path: string }): FactSink; // the record's port

// @boxxy/reporter-jsonl/server
export function reporterJsonl(config: { path: string }): ServerPlugin; // the `jsonl-file` reporter

// the server install's configuration
{
  jsonlSink: { path: '/var/lib/boxxy/facts.jsonl' },
  reporterJsonl: { path: '/var/lib/boxxy/reports.jsonl' },
}
// facts.jsonl   → {"sequence":41,"type":"attempt.settled",…}
// reports.jsonl → {"kind":"report","sequence":42,"item":"it_7k2","report":"goAhead","value":{…}}
```

- The sink appends each fact as one line, in the batch's order, and answers `stored` only after the
  append is flushed. A sink restart can append a batch twice; a consumer drops a repeat by
  `sequence`.
- The `jsonl-file` reporter takes no settings, and appends each delivery as one line.
- The server install's configuration names both paths. A deployment names neither.

### The try boundary

A try writes to a scratch repo that the server install's configuration names, and never to the
real one. No GitHub credential can be limited to a branch pattern, so the boundary is the repo. A
deployment cannot set a scratch repo, so a draft cannot widen its own reach. Every write worker
follows the rule [dispatch](./dispatch.md) states for an item on a draft; for these plug-ins that
means:

- **A merge** uses the scratch GitHub port on a draft, and the live one
  otherwise.
- **A pull request outside the try target** ends a merge `blocked`, so a try copied at a step
  that writes to a live pull request reaches nothing real.
- **A push by an agent** runs as the server install's `tryAgent` on a draft, whatever agent the
  recipe names, with an environment that reaches the scratch repos alone.

## Constraints

- No package in `libs/`, `modules/`, `adapters/` or `apps/` names a pull request, a review, a merge
  or a forge.
- `startServer` refuses to start when two plug-ins declare one worker, function or reporter name, when a
  plug-in's `hosts`, `functions` or `reporters` misses one its declaration names, or when
  `middleware` is empty.
- The server refuses a call that leaves the chain with no `caller`, as `call_refused` with the
  reason `no caller`.
- A refused call writes one `call.refused` fact and nothing else. The server writes it, after the
  chain answers `refused`.
- A middleware refuses only before it calls `next()`. Once `next()` resolves, the call's answer is
  the one `next()` gave: the server ignores any other answer the middleware returns.
- A middleware that calls `next` more than once gets the first answer again, and the call runs once.
- A call made through `call.boxxy` more than 4 calls deep answers `call_refused` with the reason
  `too deep`, so a middleware that calls the procedure it guards can't loop.
- The merge job reports `touched` as the pull request's entity id, `github:pull_request:` with
  GitHub's own id, which its call to GitHub returns.
- A recipe that names a worker no plug-in in the server install hosts is the check's
  `unknown-worker` fault, so a deployment that needs a plug-in fails to load where it is missing.
- The merge job is safe to run twice for one attempt, as [the kit](./kit.md#a-function)
  requires: a merge of a pull request already merged at the head answers `merged`.
- A value that fails the step's outcome schema fails the attempt, from any worker.
- An agent process and a command get the environment their configuration names, and nothing from
  the server's own environment.
- `worker-agent-sdk` refuses a recipe that names an agent with `steps` for a step outside them, a
  recipe whose `tools` are not all in its agent's inventory, and a recipe for a step in
  `requireListed` whose agent lists no such step, at the version's put. Before each start, it
  checks the run's step and `repo` against the agent's `steps` and `repos` again, and a run outside them fails with the reason `agent out of scope`, so a
  configuration change after the claim can't move a credential.
  [0019](../../decisions/0019-credential-scope-in-server-config.md)
- When the SDK's structured output retries run out (`error_max_structured_output_retries`), the
  attempt fails and spends an attempt.
- A server restart ends every agent query and command; each attempt reads `gone` and is returned.
- The merge job merges only when the pull request's head equals every head in `heads`, the pull
  request has no conflict, and every required check is green at that head. A head that differs
  ends the run `stale`. The required checks are the union of `checks` and the base branch's own.
- The merge job refuses a pull request in a repo outside its configuration's `repos`, and on a
  draft one outside the attempt's own try target, and the run ends `blocked`.
- A worker reads the scratch repo and the try agent from the server install's configuration, and
  never from a deployment, an item or a run's input.
- A write worker has a try target for a repo only when its configuration names a scratch repo for
  it. With none, dispatch refuses the attempt before the worker starts.
- The server refuses to start when a scratch repo is also in `repos`, or when the try agent's
  environment reaches a repo outside the scratch repos.

## Decisions

- **An agent never decides a merge.** The merge job applies one pure rule to what GitHub reports.
- **A worker hosted in the server defines the step it serves,** so the merge step lives in
  `@boxxy/github`. A step an agent runs lives in the deployment.
  [0005](../../decisions/0005-the-core-stays-generic.md)
- **boxxy ships the agent SDK worker, the `proc` worker for processes and the `fn` worker for
  functions.** Agents are one sort
  of worker; a deployment moves a step between workers by changing its recipe.
- **The agent loop belongs to the worker.** Turns, tool calls and their retries happen inside an
  attempt, and the engine sees only the attempt's outcome.
  [0020](../../decisions/0020-boxxy-keeps-its-own-flow-engine.md)
- **A try pushes to a scratch repo that the server install's configuration names.**
  [0019](../../decisions/0019-credential-scope-in-server-config.md)
- **Middleware in the server install names each caller and decides what it may do.** boxxy keeps no
  person, role or permission of its own.
  [0021](../../decisions/0021-server-middleware-names-and-checks-callers.md)

## Designer's calls and assumptions

- **The merge step takes a list of heads and a list of checks.** The flow decides what must cover a
  head before a merge, such as a review, a verify or a person's go-ahead. The option turned down is
  a field per sort of check, or go-ahead rules in the merge job, which would put one owner's flow
  into the plug-in.
- **An agent's outcome is the SDK's structured output.** The SDK checks the value and re-prompts
  while the agent can still correct it. The option turned down is a CLI call the agent makes to
  finish, which needs a token and a procedure per attempt.
- **A run's repo is checked against an agent's `repos` at start, not at put.** The repo comes from
  the item's input, which the put never sees, so the check before each start is the earliest. The
  option turned down is a repo declared on each recipe, which would tie a recipe to one repo.
- **The SDK facts above come from the
  [agent session facts spike](https://github.com/zgeoff/atc/tree/spike/agent-session-facts/docs/design/headless-sessions/spikes/agent-session-facts),**
  run against a fake provider with no live model: the result fields, the draft-07 schema rule,
  cumulative usage on resume, and that an aborted query yields no result and then resumes. Before
  building `read`, the builder runs one live session with one resume and checks the subtraction.

## Accepted risks

- **Middleware is not versioned and can't be tried.** It lives in the server install, so a change to
  who may do what reaches every item at the server's restart, with no draft first. It reaches the
  owner, who sees each refusal as a `call.refused` fact and reverts the server install to put it
  right.

- **An aborted query's tokens count on the next attempt of its session.** An aborted query yields no
  result, so its usage first shows in the next result's totals. It reaches the owner as one attempt
  that looks costlier than it was; the record shows the stop before it.
- **A server restart loses every agent query and command.** It reaches the owner as runs that start
  again from their input. Each returned attempt shows in the record, and the recipe's
  `returnedMax` bounds the repeats.
- **A session resumes only on the host that ran it,** because the SDK keeps transcripts in local
  files. A move to another host loses the sessions a `continues` needs; those attempts start fresh
  from their input, and the record shows each fresh start.
- **A scratch repo falls behind its real repo.** The try's record shows the start commit, and a push
  of the real repo's branch to the scratch repo puts it right.
- **Two tries that push to one scratch repo can collide on a branch name.** It shows as a failed try
  in its record, and a second try puts it right.

## Builder decides

- The names of internal functions and files, and the adapters' module paths.
- How the agent worker keeps one mirror per repo and names each worktree.
- The wording of each refusal at start-up.

## Out of scope

- The owner's plug-ins and adapters for their own tools: they live in the owner's deployment repo
  and are published under the owner's scope. See [What lives where](./README.md#what-lives-where).
- Review and verify: a deployment runs them as agent steps, as commands, or through a plug-in of
  its own.
- A merge queue or a merge train. A deployment's flow decides how its items land.
- How a run gets a seat: [dispatch](./dispatch.md). The facts each attempt emits:
  [the record](./record.md). Drafts and tries: [developing a deployment](./dev-loop.md).

## Open questions

- **For the owner: which repos get a scratch repo first?** The scratch repos, the scratch token and
  the try agent are set up outside boxxy. Until then, no write worker runs for an item on a draft.
  Tests and the plan still work.
