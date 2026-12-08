# Plug-ins and the server install

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md),
  [0019](../../decisions/0019-credential-scope-in-server-config.md)

boxxy's repo ships two plug-ins: `worker-process`, which runs each agent session as a local
process, and `forge-github`, which reads and merges pull requests on GitHub. Each carries next to no
opinion on how the owner works, so the example deployment runs on them with nothing outside the
repo. An owner's server install composes `@boxxy/server` with these plug-ins, the adapters it
picks, and the owner's own adapters for their own tools.
[What lives where](./README.md#what-lives-where) says which repo holds each part.

## Shape

```mermaid
flowchart LR
  install[server install] -->|"startServer(parts)"| server["@boxxy/server"]
  install --> plugins[plug-ins]
  install --> adapters[adapters]
  server --> dispatch
  dispatch -->|"WorkerPort"| process[worker-process]
  dispatch -->|"WorkerPort"| merge[forge-github merge job]
  process -->|"claude -p"| agent[agent process]
  agent -->|"attempt.finish"| server
  merge --> github[GitHub]
```

## Contracts

### The server install

`@boxxy/server` is a library. An install calls its start function once, with every part it picks.
The default entry in boxxy's repo passes only boxxy's own parts.

```ts
// the owner's server install
import { startServer } from '@boxxy/server';
import { sqliteStore, bunBundler, tokenAuth } from '@boxxy/server/adapters';
import { workerProcess } from '@boxxy/worker-process';
import { forgeGithub } from '@boxxy/forge-github';

const server = await startServer({
  config, // the server's configuration, parsed at start-up
  store: sqliteStore({ path: '/var/lib/boxxy/boxxy.db' }),
  bundler: bunBundler(),
  auth: [tokenAuth({ tokens: config.ownerTokens })],
  plugins: [workerProcess(config.workerProcess), forgeGithub(config.forgeGithub)],
  sinks: [], // the record's consumers; none keeps the facts in the outbox only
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

// what a plug-in package exports for the server; the kit's `Plugin` is what a deployment imports
interface ServerPlugin {
  readonly plugin: Plugin; // the kit's declaration: its workers and the steps they serve
  readonly hosts: Readonly<Record<string, WorkerPort>>; // one per worker name, as dispatch defines
}

// proves that a call to the owner's procedures comes from the owner
interface OwnerAuth {
  readonly name: string;
  check(request: Request): Promise<{ kind: 'owner'; who: string } | { kind: 'not-mine' }>;
}

interface RunningServer {
  readonly url: string;
  stop(): Promise<void>; // stops claiming, waits for the transactions in flight, then exits
}
```

### worker-process

`worker-process` runs `claude -p --output-format json` in a fresh git worktree, one process per
attempt.

```ts
// @boxxy/worker-process
export const agentProcess = defineWorker({
  name: 'agent-process',
  settings: z.object({
    agent: z.string(), // an entry in the install's configuration, which gives the environment
    model: z.string(),
    effort: z.string(),
    prompt: z.string(), // a prompt in the deployment; its template reads the run's input
  }),
  can: { continue: true },
  effects: 'write',
});
```

```ts
// the install's configuration for worker-process
{
  root: '/var/lib/boxxy/work', // mirrors and worktrees live here
  agents: {
    // the environment each agent's process gets, and nothing else
    boxxy: {
      env: { GITHUB_TOKEN: { secret: 'github-boxxy' }, ANTHROPIC_API_KEY: { secret: 'anthropic' } },
    },
  },
}
```

| Port call | What `worker-process` does                                                            |
| --------- | ------------------------------------------------------------------------------------- |
| `start`   | fetches the repo mirror, adds a worktree at the start commit, spawns `claude -p`      |
| `read`    | `going` while the process runs; on exit, `done` or `failed` from the JSON output      |
| `answer`  | never called: the worker asks no questions                                            |
| `wake`    | never called: the worker never sleeps                                                 |
| `stop`    | kills the process; the worktree stays                                                 |
| `forget`  | removes the attempt's worktree                                                        |

The repo comes from the run's field bag, under `repo`. A run with no `repo` field runs in an empty
folder. A start with `continues` spawns `claude -p --resume <session id>` in the worktree of the
attempt it continues. The `recorded` bag holds `repo` and `startCommit`.

An agent ends its attempt with one call to the server. The server checks the value against the
step's schema at the call, and returns an invalid value to the agent without failing the attempt:

```sh
boxxy attempt finish --outcome built --value-file out.json
# → {"kind":"recorded","run":"build/1","attempt":2}
#   or exit 1: {"error":{"code":"invalid_value","issues":[{"path":"pullRequest.number",
#   "message":"expected number"}]}}
```

`worker-process` puts the server's URL and a token for this attempt alone in the process's
environment. On exit, `read` answers `done` with the value the call recorded, or `failed` with the
reason `exited with no outcome`. The JSON output gives the session id and the usage by model.

### forge-github

`forge-github` holds the `Forge` port, its GitHub adapter, the `merge` step and the merge job. The
port is internal to the plug-in.

```ts
// @boxxy/forge-github
export const merge = defineStep({
  name: 'merge',
  input: z.object({
    pullRequest,
    heads: z.array(z.string()).min(1), // every head the flow requires; each must be the current one
    signedOffHead: z.string().nullable(), // the head a person approved, when a sign-off ran
  }),
  outcomes: {
    merged: z.object({ commit: z.string() }),
    repair: z.object({ cause: z.enum(['conflict', 'checks-red']), failed: z.array(z.string()) }),
    stale: z.object({ head: z.string() }), // the current head is not every head in `heads`
    'needs-signoff': z.object({
      head: z.string(),
      rules: z.array(z.string()), // the sign-off rules that matched
      truncated: z.boolean(), // GitHub cut the changed paths short
    }),
    closed: z.object({}),
    stalled: z.object({ pending: z.array(z.string()) }), // a required check stayed pending
    refused: z.object({ reason: z.string() }), // GitHub refused a clean, green head
    // no pull request to read, or a repo the job may not write to
    blocked: z.object({ reason: z.string() }),
  },
});

export const mergeJob = defineWorker({
  name: 'merge-job',
  settings: z.object({
    method: z.enum(['merge', 'squash', 'rebase']),
    checks: z.array(z.string()), // required beside the base branch's own required checks
    signoff: z.array(z.object({ name: z.string(), paths: z.array(z.string()) })), // path globs
  }),
  can: { continue: false },
  effects: 'write',
});

const pullRequest = z.object({ repo: z.string(), number: z.number().int(), url: z.string() });
```

```ts
// inside @boxxy/forge-github. Adapters: GitHub, and an in-memory fake for its tests.
interface Forge {
  readPullRequest(ref: PullRequestRef): Promise<PullRequestReading | Unreadable>;
  merge(request: MergeRequest): Promise<MergeAnswer>; // the ref, the head, the method, the title
}

interface PullRequestReading {
  readonly state: 'open' | 'merged' | 'closed';
  readonly head: string;
  readonly mergeable: 'clean' | 'conflict' | 'unknown';
  readonly baseRequired: readonly string[]; // the base branch's required checks
  readonly checks: ReadonlyMap<string, 'success' | 'failure' | 'pending'>;
  readonly changedPaths: { kind: 'all' | 'truncated'; paths: readonly string[] };
  readonly mergeCommit: string | null;
}
```

```ts
// the install's configuration for forge-github
{
  app: { id: 1234, key: { secret: 'github-app-key' } }, // the live token: the App's installation
  repos: ['acme/widgets'], // the repos the merge job may write to
  scratch: { 'acme/widgets': 'acme/widgets-scratch' }, // the try target: real repo to scratch repo
  scratchToken: { secret: 'github-scratch' }, // a token that reaches the scratch repos alone
}
```

### The try boundary

A try writes to a scratch repo that the install's configuration names, and never to the real one.
No GitHub credential can be limited to a branch pattern, so the boundary is the repo. A deployment
cannot set a scratch repo, so a draft cannot widen its own reach.

- **A merge or a read of a pull request.** For a live item, the App's installation token. On a
  draft, the scratch token. `forge-github` builds one `Forge` adapter with each, and gives the merge
  job the scratch one for an item on a draft.
- **A push by an agent.** For a live item, the environment of the agent the recipe names. On a
  draft, the environment of the try agent that the worker's configuration names, whatever agent
  the recipe names. Every worker plug-in that hosts agents follows this rule.

## Constraints

- No package in boxxy's repo outside `plugins/` names a pull request, a review, a merge or a forge.
- `startServer` refuses to start when two plug-ins declare one worker name, when a plug-in's
  `hosts` misses a worker its declaration names, or when `auth` is empty.
- A deployment's recipe that names a worker no plug-in in the install hosts is the check's
  `unknown-worker` fault, so a deployment that needs a plug-in fails to load where it is missing.
- An agent process gets the environment its agent entry names, and nothing from the server's own
  environment.
- An attempt's token reaches only `attempt.finish` and the reads of that attempt's own run, and
  stops working when the attempt settles.
- Only the attempt's own token can finish it. A second call with the same outcome and value answers
  `recorded` again and changes nothing.
- When the agent's value fails the step's schema, the server records nothing and returns every
  schema issue.
- A process that exits before a finish call settles `failed`. A server restart kills every agent
  process, and each attempt reads `gone` and is lost.
- The merge job merges only when the pull request's head equals every head in `heads`, the pull
  request has no conflict, and every required check is green at that head. A head that differs
  ends the run `stale`.
- The required checks are the union of the merge job's `checks` and the base branch's required
  checks.
- When a sign-off rule's paths match the changed paths, or GitHub cut the changed paths short, the
  merge ends `needs-signoff` unless `signedOffHead` is the current head.
- The merge job refuses a pull request in a repo outside its configuration's `repos`, and the run
  ends `blocked`.
- On a draft, the merge job holds only the scratch `Forge`. It refuses a pull request outside the
  scratch repos, and the run ends `blocked`.
- A worker reads the scratch repo and the try agent from the install's configuration, and never
  from a deployment, an item or a run's input.
- A worker has a try target for a repo only when its configuration names a scratch repo for it.
  With none, [dispatch](./dispatch.md) refuses the attempt before a worker starts.
- The server refuses to start when a scratch repo is also a real repo in `repos`, or when the try
  agent's entry is not scoped to the scratch repos alone.

## Decisions

- **An agent never decides a merge.** The merge job applies one pure rule to what GitHub reports.
- **A worker hosted in the server defines the step it serves.** The merge job needs the merge
  step's exact input, so the step lives in `forge-github`. A step an agent runs lives in the
  deployment. [0005](../../decisions/0005-the-core-stays-generic.md)
- **A try pushes to a scratch repo that the install's configuration names.**
  [0019](../../decisions/0019-credential-scope-in-server-config.md)

## Designer's calls and assumptions

- **The merge step takes a list of heads.** A deployment's flow decides which steps must cover a
  head before a merge, such as a review and a verify. The option turned down is one named field per
  kind of check, which would put one owner's flow into the plug-in.
- **An agent reports its outcome through a call, not through its last message.** The call is
  checked against the schema while the agent can still correct the value. The option turned down is
  parsing the JSON output's final message, which the agent can no longer change.
- **`worker-process` asks no questions.** A step that needs a person declares an outcome for it,
  and the flow starts a run on the `person` worker.
- **Assumes `claude -p --output-format json` prints the session id and the usage by model.** Its
  docs list both. Before building `read`, the builder runs one session and reads the output. When
  usage by model is missing, `read` reports the usage under the recipe's model.
- **Assumes `--resume` continues a session from the same working folder.** Before building
  `continues`, the builder resumes one session in its worktree. When it fails, the worker declares
  `can: { continue: false }`.

## Accepted risks

- **A server restart loses every agent process.** It reaches the owner as runs that start again
  from their input, at the cost of the lost work. Each lost attempt shows in the record, and the
  recipe's attempts bound the repeats.
- **A scratch repo falls behind its real repo.** It reaches the owner, whose try fails to apply or
  runs against old code. The try's record shows the start commit, and a push of the real repo's
  branch to the scratch repo puts it right.
- **Two tries that push to one scratch repo can collide on a branch name.** It reaches the owner as
  a failed try, which shows in the try's record. A second try puts it right.

## Builder decides

- The names of internal functions and files, and the adapters' module paths.
- How `worker-process` keeps one mirror per repo and names each worktree.
- The wording of each refusal at start-up.

## Out of scope

- A worker host for any tool of the owner's, a caller proof, a notifier and a consumer of the
  record: the owner's adapters, in the owner's server install. See
  [the open question](./README.md#open-questions).
- A review or a verify tool: an agent runs it inside its session, and the deployment's step holds
  its outcome.
- A merge queue or a merge train. A deployment's flow decides how its items land.
- How a run gets a seat: [dispatch](./dispatch.md). The facts each attempt emits:
  [the record](./record.md). Drafts and tries: [developing a deployment](./dev-loop.md).

## Open questions

- **For the owner: which repos get a scratch repo first?** The scratch repos, the scratch token and
  the try agent's entry are set up outside boxxy. Until then, no write worker can run for an item
  on a draft. Tests and the plan still work.
