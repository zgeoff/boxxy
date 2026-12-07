# The software plug-in

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md),
  [0019](../../decisions/0019-credential-scope-in-server-config.md)

Software work is the first kind of work boxxy runs: an idea is triaged, designed, built, reviewed,
verified and merged. Everything the server knows about that work moves into plug-ins built on
[the kit](./kit.md) alone. `@boxxy/software` declares the steps, the starter flows and the ports to
a forge, a review tool and a verify tool. Three adapters and one worker host ship beside it.

## Shape

```mermaid
flowchart LR
  idea[idea flow] -->|"files an item of the kind"| build[build flow]
  build --> session[agent-session worker]
  build --> jobs[review-gate and merge jobs]
  build --> person[person worker]
  session -->|"outcome and value"| server[boxxy server]
  jobs --> gate[ReviewGate port]
  jobs --> forge[Forge port]
  gate --> noslop[noslop adapter]
  forge --> github[GitHub adapter]
```

## Contracts

### The plug-ins

| Package                 | Holds                                                                    |
| ----------------------- | ------------------------------------------------------------------------ |
| `@boxxy/software`       | the steps, the starter flows, the job workers, and the three ports       |
| `@boxxy/worker-atc`     | the `agent-session` worker, which hosts each attempt as a session in atc |
| `@boxxy/forge-github`   | the `Forge` port's adapter for GitHub                                    |
| `@boxxy/review-noslop`  | the `ReviewGate` port's adapter for noslop                               |
| `@boxxy/verify-wringer` | the `Verifier` port's adapter for wringer                                |

The server builds each adapter from its own config, and passes it to the job workers of
`@boxxy/software`.

### The steps

Each step keeps the outcome names of the phase it replaces, so a deployment's prompts and reports
keep their words.

```ts
// @boxxy/software
export const build = defineStep({
  name: 'build',
  input: z.object({
    plan: z.string().nullable(), // the design's text, when a design ran
    findings: z.array(finding), // what the last review, verify, merge or sign-off sent back
    criteria: z.array(criterion), // the item's acceptance lines
  }),
  outcomes: {
    built: z.object({
      pullRequest,
      evidence: z.array(z.object({ criterion: z.string(), check: z.string(), commit: z.string() })),
      openItems: z.array(openItem), // work the build found and did not do
      friction: z.array(friction),
    }),
    blocked: z.object({ reason: z.string(), friction: z.array(friction) }),
    abandoned: z.object({ reason: z.string() }),
  },
});

export const merge = defineStep({
  name: 'merge',
  input: z.object({
    pullRequest,
    reviewedHead: z.string(), // the head the review passed
    signedOffHead: z.string().nullable(), // the head the owner approved, when a sign-off ran
  }),
  outcomes: {
    merged: z.object({ commit: z.string(), byBoxxy: z.boolean() }),
    repair: z.object({ cause: z.enum(['conflict', 'checks-red']), failed: z.array(z.string()) }),
    stale: z.object({ head: z.string() }), // the head is not the head the review passed
    'needs-signoff': z.object({
      head: z.string(),
      rules: z.array(z.string()), // the sign-off rules that matched
      paths: z.array(z.string()).max(50),
      truncated: z.boolean(), // the forge cut the changed paths short
    }),
    closed: z.object({}),
    stalled: z.object({ pending: z.array(z.string()) }), // a required check stayed pending
    refused: z.object({ reason: z.string() }), // the forge refused a clean, green head
    blocked: z.object({ reason: z.string() }), // no pull request to read, or no head in it
  },
});

export const signoff = defineStep({
  name: 'signoff',
  input: z.object({ pullRequest, head: z.string(), rules: z.array(z.string()), paths: z.array(z.string()) }),
  outcomes: {
    approved: z.object({ head: z.string() }),
    'changes-requested': z.object({ head: z.string(), findings: z.array(finding) }),
  },
});

const pullRequest = z.object({ repo: z.string(), number: z.number().int().positive(), url: z.string() });
const finding = z.object({ text: z.string(), path: z.string().optional(), line: z.number().optional() });
const openItem = z.object({ kind: z.string(), title: z.string(), body: z.string(), repo: z.string().optional() });
const friction = z.object({ target: z.object({ kind: z.string(), name: z.string() }), change: z.string() });
```

| Step         | Input                                 | Outcomes                                                                                                          |
| ------------ | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `triage`     | title, body                           | `accepted` (kind, design mode, acceptance, body), `duplicate` (of), `declined`, `needs-owner` (question), `split` (parts) |
| `design`     | title, body, criteria                 | `designed` (text, location, acceptance, open items), `blocked`, `abandoned`                                       |
| `run-review` | pull request, round, the earlier head | `ran` (the review tool's raw result), `failed`                                                                    |
| `review`     | pull request, round, the raw result   | `passed` (head), `changes-requested` (head, findings, answer hint), `failed` (reason)                             |
| `verify`     | pull request, head                    | `verified`, `failed` (features), `blocked` (question), `abandoned`                                                |
| `check-live` | pull request, merge commit, criteria  | `confirmed` (lines), `broken` (lines, bug), `blocked`, `abandoned`                                                |

Each outcome of a step that an agent runs carries `friction`: the changes to a skill, a rule or a
tool that the agent suggests.

### The workers

```ts
// @boxxy/worker-atc
export const agentSession = defineWorker({
  name: 'agent-session',
  settings: z.object({
    agent: z.string(), // the worker host's agent entry, which fixes the credential it gets
    model: z.string(),
    effort: z.string(),
    prompt: z.string(), // a prompt in the deployment; its template reads the run's input
    skills: z.array(z.string()),
  }),
  can: { continue: true },
});

// @boxxy/software; the server passes it the Forge
export const mergeJob = defineWorker({
  name: 'merge-job',
  settings: z.object({
    method: z.enum(['merge', 'squash', 'rebase']),
    checks: z.array(z.string()), // required beside the base branch's own required checks
    signoff: z.array(z.object({ name: z.string(), paths: z.array(z.string()) })), // path globs
  }),
  can: { continue: false },
});
```

| Worker            | Runs                                                  | Effects | An attempt ends when                                   |
| ----------------- | ----------------------------------------------------- | ------- | ------------------------------------------------------ |
| `agent-session`   | triage, design, build, run-review, verify, check-live | write   | the agent sends an outcome and its value               |
| `review-gate-job` | review                                                | write   | the server has checked and posted the raw result       |
| `merge-job`       | merge                                                 | write   | the merge rule, applied on each tick, names an outcome |
| `person`          | signoff, an attended design                           | read    | the owner answers through the CLI or the MCP server    |

`review-gate-job` takes no settings. The `person` worker is the server's own, and
[dispatch](./dispatch.md) defines it.

An agent ends its attempt with one call. The server checks the value against the step's schema for
that outcome:

```sh
boxxy attempt finish --outcome built --value-file out.json
# → {"kind":"recorded","run":"build/1","attempt":2}
#   or exit 1: {"error":{"code":"invalid_value","issues":[{"path":"pullRequest.number",
#   "message":"expected number"}]}}
```

### The ports

```ts
// @boxxy/software. Adapters: GitHub, and an in-memory fake in @boxxy/testing.
interface Forge {
  readPullRequest(ref: PullRequestRef): Promise<PullRequestReading | Unreadable>;
  merge(request: { ref: PullRequestRef; head: string; method: MergeMethod; title: string }): Promise<MergeAnswer>;
  resolveCommit(repo: string, ref: string): Promise<string | null>;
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

// Adapters: noslop. `buildCommand` is pure; `accept` runs in the server and posts the result.
interface ReviewGate {
  buildCommand(round: { pullRequest: PullRequestRef; number: number; earlierHead: string | null }): string;
  accept(round: { pullRequest: PullRequestRef; number: number }, rawResult: string): Promise<GateReading>;
}

// Adapters: wringer. Reads the verdict that the verify agent recorded for a head.
interface Verifier {
  readVerdict(ref: PullRequestRef, head: string): Promise<'verified' | 'failed' | 'none'>;
}
```

### The starter flows

The plug-in ships four flows. A deployment uses one as it is, or writes its own from the same
steps.

| Flow           | Path                                                                              |
| -------------- | --------------------------------------------------------------------------------- |
| `idea`         | triage, then file an item of the kind triage set, or one item per part of a split |
| `build`        | an attended design when the item asks for one, then build, review, verify, merge  |
| `design-build` | design, then the `build` flow's path from its build                               |
| `design-only`  | design, then file the open items the design named                                 |

```ts
// @boxxy/software: the build flow, in outline. The kit doc shows a flow of this shape in full.
async run(item, { design, build, runReview, review, verify, merge, signoff }, { items }) {
  // an attended design, when item.fields.designMode === 'attended'
  // loop, with at most 3 send-backs for each cause:
  //   build/<n>, continuing build/<n-1>, with the findings that sent the item back
  //   file each open item the build found, as kind `idea`
  //   run-review/<n>, then review/<n> on its raw result; `changes-requested` sends back
  //   verify/<n>; `failed` sends back with the failing features
  //   merge/<n>: `repair` and `stale` send back; `needs-signoff` starts signoff/<n>,
  //     and `approved` starts the merge again with the approved head
  // end('merged'), or hold with the outcome's name
}
```

Each line of the rules file that the deployment replaces has one place in this shape:

| Rules file                            | Becomes                                                              |
| ------------------------------------- | -------------------------------------------------------------------- |
| `maxAttempts`, and an `again` edge    | the recipe's `attempts` and `again`                                  |
| `timeoutMinutes`                      | the recipe's `timeoutMinutes`                                        |
| `{ to: build, max: 3, resume: true }` | a loop bound in the flow, and `continues` on the next build's start  |
| `skipWhen: [{ designMode: agent }]`   | an `if` on the item's fields                                         |
| `{ hold: reason }`, `end`             | `hold(reason)`, `end(reason)`                                        |
| a kind's `pipeline` and `recipes`     | a kind's `flow` and `recipes`                                        |
| `merge.signoff` path rules            | the merge job's settings, `needs-signoff`, and the `signoff` step    |
| the skills pin and `sleep`            | the `agent-session` worker's settings in the deployment              |
| `limits` and `pools`                  | the deployment's limits and pools, which [the kit](./kit.md) defines |

### What a run records for a rerun

```ts
// @boxxy/worker-atc reports this for each attempt; the record doc owns the fact that carries it
interface WorkspaceReading {
  readonly repo: string;
  readonly startCommit: string; // the commit the workspace was cloned at
  readonly endCommit: string | null; // the branch tip when the attempt ended
  readonly imageDigest: string | null; // null when the worker host reports none
}
```

### The try target

A deployment names a scratch repo for each repo it works on, and one agent whose credential reaches
the scratch repos alone:

```ts
// the deployment's settings for @boxxy/software
{ tryTargets: { 'acme/widgets': 'acme/widgets-scratch' }, tryAgent: 'boxxy-try' }
```

## Constraints

- A package outside `plugins/` never names a pull request, a review, a merge or a forge.
- When an agent's value fails the step's schema, the server records nothing and returns every
  schema issue.
- Only the session of an attempt can finish that attempt. A second call with the same outcome and
  value answers `recorded` again and changes nothing.
- The review job passes a pull request only when the gate's reading covers the pull request's
  current head. A reading for another head ends the run `failed`.
- The first review of an item is a full review. Each later review checks only the answers to the
  open findings.
- The merge job merges only when the head is the head the review passed, the pull request has no
  conflict, and every required check is green at that head.
- The required checks are the union of the merge job's `checks` and the base branch's required
  checks.
- When a sign-off rule's paths match the changed paths, or the forge cut the changed paths short,
  the merge ends `needs-signoff` unless `signedOffHead` is the current head.
- An approval covers one head. After a push, the merge ends `needs-signoff` again.
- The merge job refuses a pull request in a repo that the item's fields do not name, and the run
  ends `blocked`.
- The flow files a build's open items as kind `idea`, each under a key made from the item's key and
  the open item's title, so a second evaluation files none twice.
- After an `accepted` triage, the `idea` flow files an item of the kind triage set, under a key
  made from the idea's key, and the idea ends `accepted`.
- Each send-back cause has its own count of 3: a review's `changes-requested`, a verify's `failed`,
  a merge's `repair`, a merge's `stale`, and a sign-off's `changes-requested`. The fourth holds the
  item with `rounds used up`.
- On a draft, the `agent-session` worker starts only the try agent, and points the workspace's
  remote at the scratch repo of the item's repo.
- On a draft, the merge job and the review job refuse a pull request outside a scratch repo, and
  the run ends `blocked`. A copied item's history holds pull requests in the real repo.
- On a draft, an item whose repo has no scratch repo holds with `no try target` before any run
  starts.
- The server refuses a deployment whose `tryAgent` is not scoped, in the server's config, to the
  scratch repos alone.

## Decisions

- **The forge, the review tool and the verify tool are ports of the software plug-in.** The core
  has no port for any of them. [0005](../../decisions/0005-the-core-stays-generic.md)
- **A typed outcome replaces the close-out.** A step's schema says what an agent must send, and the
  flow reads it as data.
- **An agent never decides a merge.** The merge job applies one pure rule to what the forge
  reports.
- **A try pushes to a scratch repo.** No forge credential can be limited to a branch pattern, so
  the boundary is the repo.
- **The server's agent scoping picks the try agent,** as it picks the agent that gets a review's
  read-only token. [0019](../../decisions/0019-credential-scope-in-server-config.md)

## Designer's calls and assumptions

- **A review is two steps.** `run-review` is an agent session that runs the review tool, and
  `review` is a job that checks and posts the result with keys that only the server holds. The
  option turned down is one step whose worker does both: that worker would need the software
  plug-in to import the worker host's plug-in, which the layout forbids.
- **Verify stays an agent session.** The agent drives the real app, and the `Verifier` port only
  reads the verdict it recorded. The option turned down is a `verify-run` job worker.
- **A person's send-back is an outcome of `signoff`.** The merge step has no `changes-requested`
  outcome, since the merge no longer reads the owner's verdict from the forge.
- **Triage files a new item of the kind it set.** An item's kind is fixed when it is filed, since
  the kind picks the flow. The option turned down is a flow that changes its own item's kind.
- **Sleep thresholds and the skills pin are settings of the worker host's plug-in,** since only an
  agent session sleeps or loads skills.
- **Assumes the worker host returns the commit it pinned for a workspace when it starts a
  session.** Its docs say it pins a source to a commit and clones that commit. Before building on
  the commit, the builder reads the session record that a start returns. When the record holds no
  commit, the worker resolves the ref through `Forge.resolveCommit` and starts the session at that
  commit.
- **Assumes the worker can set a workspace's remote before the agent starts.** The worker host
  clones the source and strips its credentials. Before building on the remote, the builder starts
  one session with a second remote and pushes to it. When the host cannot set one, the try agent's
  prompt names the scratch repo, and the credential's scope still stops a push to any other repo.

## Accepted risks

- **A scratch repo falls behind its real repo.** It reaches the owner, whose try fails to apply or
  runs against old code. The try's record shows the start commit, and a push of the real repo's
  branch to the scratch repo puts it right.
- **A try leaves an open pull request in the scratch repo.** It reaches the owner, who sees it in
  the scratch repo's list and closes it.

## Builder decides

- The names of internal functions and files, and how the steps are split across files.
- The fields of each step's input and outcomes beyond those shown, taken from the close-out schemas
  the steps replace.
- How the flow makes a key for a filed open item from its title.
- The wording of each prompt template and each hold reason.

## Out of scope

- A merge queue or a merge train. Each item merges alone, and a conflict goes back to the build.
- How a run gets a seat, how a person answers, and how a question reaches the owner:
  [dispatch](./dispatch.md).
- How a flow is evaluated, and what an item stores: [the engine](./engine.md).
- The facts each attempt emits: [the record](./record.md).
- Drafts, the plan and the try: [developing a deployment](./dev-loop.md).

## Open questions

- **For the owner: how do many pull requests a day land?** The options are a train built as a step
  and a worker in this plug-in, or the forge's own merge queue behind the merge job. Until then,
  each item merges alone, and a conflict sends it back to its build.
- **For the owner: which repos get a scratch repo first?** Until then, a try of a step that writes
  holds with `no try target`, and a try of triage or design runs.
