# Plug-ins and the server install

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md),
  [0019](../../decisions/0019-credential-scope-in-server-config.md)

A plug-in gives the server workers: what runs a step out in the world. boxxy's repo ships two worker
plug-ins with next to no opinion, `worker-agent-sdk` for agent sessions and `worker-process` for
commands, and `@boxxy/github`, a plug-in with one function worker that merges pull requests. A
plug-in author reads this doc to write one, with `@boxxy/github` as the worked example of a
function worker. An owner's server install composes `@boxxy/server` with the plug-ins and adapters
it picks. [What lives where](./README.md#what-lives-where) says which repo holds each part.

## Shape

```mermaid
flowchart LR
  install[server install] -->|"startServer(parts)"| server["@boxxy/server"]
  server --> dispatch
  dispatch -->|"WorkerPort"| sdk[worker-agent-sdk]
  dispatch -->|"WorkerPort"| process[worker-process]
  dispatch -->|"WorkerPort"| fn[function workers]
  sdk -->|"query()"| agent[Claude Code child process]
  process --> command[a command in a worktree]
  fn --> gh[GitHub]
```

## Contracts

### The server install

`@boxxy/server` is a library. An install calls its start function once, with every part it picks.
The default entry in boxxy's repo passes only boxxy's own parts.

```ts
// the owner's server install
import { startServer } from '@boxxy/server';
import { sqliteStore, bunBundler, tokenAuth } from '@boxxy/server/adapters';
import { workerAgentSdk } from '@boxxy/worker-agent-sdk/server';
import { github } from '@boxxy/github/server';

const server = await startServer({
  config, // the server's configuration, parsed at start-up
  store: sqliteStore({ path: '/var/lib/boxxy/boxxy.db' }),
  bundler: bunBundler(),
  auth: [tokenAuth({ tokens: config.ownerTokens })],
  plugins: [workerAgentSdk(config.agentSdk), github(config.github)],
  sinks: [], // the record's consumers; with none, the facts stay in the outbox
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
  readonly bundler: Bundler; // the engine's port
  readonly auth: readonly OwnerAuth[]; // at least one; tried in order on each owner call
  readonly plugins: readonly ServerPlugin[];
  readonly sinks: readonly FactSink[]; // the record's port
}

// what a plug-in's `/server` entry returns; the kit's `Plugin` is what a deployment imports
interface ServerPlugin {
  readonly plugin: Plugin; // the declaration: its workers and the steps they serve
  readonly hosts: Readonly<Record<string, WorkerPort>>; // one per worker name, as dispatch defines
}

interface OwnerAuth {
  readonly name: string;
  check(request: Request): Promise<{ kind: 'owner'; who: string } | { kind: 'not-mine' }>;
}

interface RunningServer {
  readonly url: string;
  stop(): Promise<void>; // stops claiming, waits for the transactions in flight, then exits
}
```

### Writing a plug-in

A plug-in publishes two entries. The declaration entry holds its steps and workers, imports only
the kit and zod, and is what a deployment imports. The `/server` entry holds the code that runs
each worker, and only a server install imports it. A deployment that imports a `/server` entry is
the kit's `imports-server-package` fault, because deployment code runs with no network and no
credentials. Server code reaches the server only when its package is published and the server is
deployed, never when a deployment commit merges.

The simplest worker is a function. The kit turns one async function into the port dispatch calls:

```ts
// @boxxy/kit
declare function defineFunctionWorker<S extends AnyStep, Settings extends z.ZodObject>(worker: {
  name: string;
  step: S; // the one step this worker serves
  settings: Settings; // what a recipe sets
  effects?: 'read' | 'write'; // `write` when left out
}): FunctionWorker<S, Settings>; // a Worker that cannot continue a run or ask a question

declare function hostFunction<S extends AnyStep, Settings extends z.ZodObject>(
  worker: FunctionWorker<S, Settings>,
  run: (input: z.output<S['input']>, context: FunctionContext<Settings>) => Promise<StepResult<S>>,
): WorkerPort;

interface FunctionContext<Settings extends z.ZodObject> {
  readonly settings: z.output<Settings>; // the recipe's settings
  readonly signal: AbortSignal; // aborted by `stop`, and when the recipe's timeout passes
  readonly attemptId: string;
  readonly draft: boolean; // the item runs on a draft
}
```

`hostFunction` starts `run` when dispatch calls `start`, answers `read` with `going` until it
settles, aborts the signal on `stop`, and parses the returned value with the step's outcome schema.

### worker-agent-sdk

`worker-agent-sdk` runs each agent attempt through the Claude Agent SDK, which spawns the Claude
Code binary as a child process in a fresh git worktree.

```ts
// @boxxy/worker-agent-sdk
export const agentSession = defineWorker({
  name: 'agent-session',
  settings: z.object({
    agent: z.string(), // an entry in the install's configuration, which gives the environment
    model: z.string(),
    effort: z.enum(['low', 'medium', 'high', 'max']),
    prompt: z.string(), // a prompt in the deployment; its template reads the run's input
    tools: z.array(z.string()), // the tools the agent may use; it sees no others
  }),
  can: { continue: true },
  effects: 'write',
});
```

```ts
// the install's configuration for worker-agent-sdk
{
  root: '/var/lib/boxxy/work', // mirrors and worktrees live here
  agents: {
    // the whole environment of each agent's process
    boxxy: { env: { GITHUB_TOKEN: { secret: 'github-boxxy' }, ANTHROPIC_API_KEY: { secret: 'anthropic' } } },
  },
  tryAgent: 'boxxy-try', // the agent every attempt on a draft runs as
}
```

| Port call | What `worker-agent-sdk` does                                                              |
| --------- | ----------------------------------------------------------------------------------------- |
| `start`   | adds a worktree at the start commit and calls `query()` with the options below            |
| `read`    | `going` while the query runs; on its result, `done`, `asked` or `failed`                  |
| `answer`  | resumes the session by its id with the person's answer to the deferred question           |
| `wake`    | never called: the worker never sleeps                                                     |
| `stop`    | aborts the query through its abort controller; the worktree stays                         |
| `forget`  | removes the attempt's worktree                                                            |

The options of each `query()`:

- `cwd` is the worktree, and `model`, `effort` and the tools come from the recipe's settings.
- `permissionMode: 'dontAsk'`, so a tool outside the recipe's list is refused, never prompted.
- `env` is the agent entry's environment and nothing else. The SDK's `env` replaces the child's
  environment, so nothing of the server's reaches the agent.
- `outputFormat: { type: 'json_schema', schema }`, where `schema` is the step's outcome union, each
  member `{ outcome, value }`. `read` takes the outcome from the result's `structured_output`. The
  SDK re-prompts the agent on a value that misses the schema.
- A `PreToolUse` hook defers the built-in `AskUserQuestion` tool, so a question parks the attempt.
- `resume: <session id>` for `continues` and for an answer.

`read` maps the result's `usage` and `modelUsage` to [the record's usage](./record.md). The
`recorded` bag holds `repo`, `startCommit` and `sessionId`. The repo comes from the run's field bag,
under `repo`. A run with no `repo` field runs in an empty folder.

### worker-process

`worker-process` runs one command in a fresh worktree, then turns what the command left into the
step's outcome. A test suite, a linter and a review tool with a CLI are examples. A plug-in for the
tool supplies both functions in its `/server` entry, so the command and its parsing stay with the
tool's owner.

```ts
// @boxxy/worker-process
declare function defineProcessWorker<S extends AnyStep, Settings extends z.ZodObject>(worker: {
  name: string;
  step: S;
  settings: Settings;
  effects?: 'read' | 'write';
}): ProcessWorker<S, Settings>;

// @boxxy/worker-process/server
declare function hostProcess<S extends AnyStep, Settings extends z.ZodObject>(
  worker: ProcessWorker<S, Settings>,
  run: {
    command(input: z.output<S['input']>, settings: z.output<Settings>): readonly string[]; // argv
    env: Readonly<Record<string, string>>; // the whole environment; nothing of the server's
    outcome(folder: string, exit: { code: number; stderr: string }): Promise<StepResult<S>>;
  },
): WorkerPort;
```

The command never asks a question and never continues. `stop` kills it.

### github

`@boxxy/github` is boxxy's reference plug-in: one step, `merge`, served by one function worker
over a small GitHub port. It carries no rule about when to merge. The deployment's flow decides
which checks and heads must hold. A flow that needs a sign-off runs a `person` step first, and puts
the signed-off head in `heads`.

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

export const mergeJob = defineFunctionWorker({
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
    hosts: {
      'merge-job': hostFunction(mergeJob, (input, context) =>
        mergeIfGreen(context.draft ? scratch : live, input, context)),
    },
  };
}

// inside @boxxy/github. Adapters: GitHub, and an in-memory fake for its tests.
interface GithubPort {
  readPullRequest(ref: PullRequestRef): Promise<PullRequestReading | Unreadable>;
  merge(request: MergeRequest): Promise<MergeAnswer>; // the ref, the head, the method, the title
}

// the install's configuration for @boxxy/github
{
  app: { id: 1234, key: { secret: 'github-app-key' } },
  repos: ['acme/widgets'], // the repos the merge job may write to
  scratch: { 'acme/widgets': 'acme/widgets-scratch' }, // the try target: real repo to scratch repo
  scratchToken: { secret: 'github-scratch' },
}
```

### The try boundary

A try writes to a scratch repo that the install's configuration names, and never to the real one.
No GitHub credential can be limited to a branch pattern, so the boundary is the repo. A deployment
cannot set a scratch repo, so a draft cannot widen its own reach. Every write worker follows the
rule [dispatch](./dispatch.md) states for an item on a draft; for these plug-ins that means:

- **A merge** uses the scratch GitHub port on a draft, and the live one
  otherwise.
- **A push by an agent** runs as the install's `tryAgent` on a draft, whatever agent the recipe
  names, with an environment that reaches the scratch repos alone.

## Constraints

- No package in boxxy's repo outside `plugins/` names a pull request, a review, a merge or a forge.
- A plug-in's declaration entry imports only the kit and zod. Its `/server` entry is the only place
  its workers' code lives.
- `startServer` refuses to start when two plug-ins declare one worker name, when a plug-in's
  `hosts` misses a worker its declaration names, or when `auth` is empty.
- A recipe that names a worker no plug-in in the install hosts is the check's `unknown-worker`
  fault, so a deployment that needs a plug-in fails to load where it is missing.
- A function worker's `run` may run twice for one attempt after a server restart, so it is safe to
  run again: a merge of a pull request already merged at the head answers `merged`.
- A value that fails the step's outcome schema fails the attempt, from any worker.
- An agent process and a command get the environment their configuration names, and nothing from
  the server's own environment.
- When the SDK's structured output retries run out (`error_max_structured_output_retries`), the
  attempt fails and spends an attempt.
- A server restart ends every agent query and command; each attempt reads `gone` and is lost.
- The merge job merges only when the pull request's head equals every head in `heads`, the pull
  request has no conflict, and every required check is green at that head. A head that differs
  ends the run `stale`. The required checks are the union of `checks` and the base branch's own.
- The merge job refuses a pull request in a repo outside its configuration's `repos`, and on a
  draft one outside the scratch repos, and the run ends `blocked`.
- A worker reads the scratch repo and the try agent from the install's configuration, and never
  from a deployment, an item or a run's input.
- A write worker has a try target for a repo only when its configuration names a scratch repo for
  it. With none, dispatch refuses the attempt before the worker starts.
- The server refuses to start when a scratch repo is also in `repos`, or when the try agent's
  environment reaches a repo outside the scratch repos.

## Decisions

- **An agent never decides a merge.** The merge job applies one pure rule to what GitHub reports.
- **A worker hosted in the server defines the step it serves,** so the merge step lives in
  `@boxxy/github`. A step an agent runs lives in the deployment.
  [0005](../../decisions/0005-the-core-stays-generic.md)
- **boxxy ships the agent SDK worker, a command worker and function workers.** Agents are one kind
  of worker; a deployment moves a step between kinds by changing its recipe.
- **A try pushes to a scratch repo that the install's configuration names.**
  [0019](../../decisions/0019-credential-scope-in-server-config.md)

## Designer's calls and assumptions

- **The merge step takes a list of heads and a list of checks.** The flow decides what must cover a
  head before a merge, such as a review, a verify or a person's sign-off. The option turned down is
  a field per kind of check, or sign-off rules in the merge job, which would put one owner's flow
  into the plug-in.
- **An agent's outcome is the SDK's structured output.** The SDK checks the value and re-prompts
  while the agent can still correct it. The option turned down is a CLI call the agent makes to
  finish, which needs a token and a procedure per attempt.
- **A question is a deferred `AskUserQuestion`.** The attempt parks with its session id and gives
  up its seat, and the answer resumes the session.
- **A plug-in has a declaration entry and a `/server` entry.** The deployment bundle then holds no
  network or credential code. The option turned down is one entry, which would pull a worker's
  outside libraries into a bundle that runs with no network.
- **Assumes a deferred `AskUserQuestion` resumes with the person's answer.** The SDK docs describe a
  `PreToolUse` hook that returns `defer`, then a resume. Before building `answer`, the builder
  parks and resumes one session. When it fails, the worker declares that it asks no questions, and
  a step that needs a person declares an outcome for it.
- **Assumes an aborted query leaves its session resumable.** The SDK docs leave the session's state
  after an abort open. Before building `stop`, the builder aborts one query and resumes it. When
  the resume fails, a stopped attempt's session is never continued.
- **Assumes the SDK reports usage per query.** The result carries `usage` and `modelUsage`. Before
  building `read`, the builder runs one session and maps both. A resumed session's figures must
  cover that query alone; when they don't, `read` reports `unavailable`.

## Accepted risks

- **A server restart loses every agent query and command.** It reaches the owner as runs that start
  again from their input. Each lost attempt shows in the record, and the recipe's attempts bound
  the repeats.
- **A session resumes only on the host that ran it,** because the SDK keeps transcripts in local
  files. A move to another host loses the sessions a `continues` or an answer needs; those attempts
  fail and show in the record.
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
