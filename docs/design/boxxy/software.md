# The software plug-in

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md),
  [0019](../../decisions/0019-credential-scope-in-server-config.md)

Software work is the first kind of work boxxy runs: an idea is triaged, designed, built, reviewed,
verified and merged. Everything the server knows about that work moves out of the core.
`@boxxy/software` is a plug-in built on [the kit](./kit.md) alone: it declares the steps, the
starter flows and the job workers. A lib holds the ports to a forge, a review tool and a verify
tool, three adapters implement them, and a second plug-in hosts agent sessions.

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

### The packages

| Package                   | Kind    | Holds                                                         |
| ------------------------- | ------- | ------------------------------------------------------------- |
| `@boxxy/software`         | plug-in | the steps, the starter flows and the job workers              |
| `@boxxy/worker-atc`       | plug-in | the `agent-session` worker, which hosts each attempt in atc   |
| `@boxxy/software-ports`   | lib     | the `Forge`, `ReviewGate` and `Verifier` ports, and the fakes |
| `@boxxy/forge-github`     | adapter | the `Forge` port's adapter for GitHub                         |
| `@boxxy/review-noslop`    | adapter | the `ReviewGate` port's adapter for noslop                    |
| `@boxxy/verifier-wringer` | adapter | the `Verifier` port's adapter for wringer                     |

- The server builds each adapter from its own config, and passes it to the job workers of
  `@boxxy/software`.
- `@boxxy/software` and `@boxxy/worker-atc` are published, since a deployment imports their steps,
  flows and workers. The deployment's bundle holds the code it imports, so
  [a version's hash](./engine.md) covers the plug-in versions the deployment pins.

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
      head: z.string(), // the head the build pushed; review, verify and merge are tied to it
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
    verifiedHead: z.string(), // the head the verify covered
    signedOffHead: z.string().nullable(), // the head the owner approved, when a sign-off ran
  }),
  outcomes: {
    merged: z.object({ commit: z.string(), byBoxxy: z.boolean() }),
    repair: z.object({ cause: z.enum(['conflict', 'checks-red']), failed: z.array(z.string()) }),
    stale: z.object({ head: z.string() }), // the head is not the reviewed and verified head
    'needs-signoff': z.object({
      head: z.string(),
      rules: z.array(z.string()), // the sign-off rules that matched
      paths: z.array(z.string()).max(50),
      truncated: z.boolean(), // the forge cut the changed paths short
    }),
    closed: z.object({}),
    stalled: z.object({ pending: z.array(z.string()) }), // a required check stayed pending
    refused: z.object({ reason: z.string() }), // the forge refused a clean, green head
    // no pull request to read, no head in it, or a repo the job may not write to
    blocked: z.object({ reason: z.string() }),
  },
});

export const signoff = defineStep({
  name: 'signoff',
  input: z.object({ pullRequest, head: z.string(), rules: z.array(z.string()) }),
  outcomes: {
    approved: z.object({ head: z.string() }),
    'changes-requested': z.object({ head: z.string(), findings: z.array(finding) }),
  },
});

const pullRequest = z.object({ repo: z.string(), number: z.number().int(), url: z.string() });
const finding = z.object({ text: z.string(), path: z.string().optional() });
const openItem = z.object({ kind: z.string(), title: z.string(), body: z.string() });
const friction = z.object({ target: z.string(), change: z.string() }); // on each outcome an agent sends
```

The other steps, each with its input and then its outcomes:

- `triage` takes the title and the body. It ends `accepted` (kind, design mode, acceptance, body),
  `duplicate` (of), `declined`, `needs-owner` (question) or `split` (parts).
- `design` takes the title, the body and the criteria. It ends `designed` (text, location,
  acceptance, open items), `blocked` or `abandoned`.
- `run-review` takes the pull request, the round and the earlier head. It ends `ran` (the review
  tool's raw result) or `failed`.
- `review` takes the pull request, the round and the raw result. It ends `passed` (head),
  `changes-requested` (head, findings, answer hint) or `failed` (reason).
- `verify` takes the pull request and the head. It ends `verified` (head), `failed` (head,
  features), `blocked` (question) or `abandoned`.
- `check-live` takes the pull request, the merge commit and the criteria. It ends `confirmed`
  (lines), `broken` (lines, bug), `blocked` or `abandoned`.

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

`review-gate-job` takes no settings. [The kit](./kit.md) exports the `person` worker and defines a
worker's `effects`, and [dispatch](./dispatch.md) hosts the `person` worker.

An agent ends its attempt with one call. The server checks the value at the call, and returns an
invalid one to the agent without failing the attempt. The accepted value is what the
`agent-session` worker's `done` reading carries:

```sh
boxxy attempt finish --outcome built --value-file out.json
# → {"kind":"recorded","run":"build/1","attempt":2}
#   or exit 1: {"error":{"code":"invalid_value","issues":[{"path":"pullRequest.number",
#   "message":"expected number"}]}}
```

### The ports

```ts
// @boxxy/software-ports. Adapters: GitHub, and an in-memory fake in the same lib.
interface Forge {
  readPullRequest(ref: PullRequestRef): Promise<PullRequestReading | Unreadable>;
  merge(request: MergeRequest): Promise<MergeAnswer>; // the ref, the head, the method, the title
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

// Adapters: noslop. `buildCommand` is pure. `accept` posts through the `Forge` it is given.
interface ReviewGate {
  // a round is the pull request and the round's number
  buildCommand(round: ReviewRound & { earlierHead: string | null }): string;
  accept(round: ReviewRound, rawResult: string): Promise<GateReading>;
}

// Adapters: wringer. Reads the verdict that the verify agent recorded for a head.
interface Verifier {
  readVerdict(ref: PullRequestRef, head: string): Promise<'verified' | 'failed' | 'none'>;
}
```

### The starter flows

The plug-in ships these flows.

| Flow           | Path                                                                              |
| -------------- | --------------------------------------------------------------------------------- |
| `idea`         | triage, then file an item of the kind triage set, or one item per part of a split |
| `build`        | an attended design when the item asks for one, then build, review, verify, merge  |
| `design-build` | design, then the `build` flow's path from its build                               |
| `design-only`  | design, then file the open items the design named                                 |

This doc defines the `build` flow, and [the kit](./kit.md) shows how to write a flow. A round is
one build and what follows it, and `<n>` counts rounds from 1:

```ts
// @boxxy/software: the build flow, in outline
async run(item, { design, build, runReview, review, verify, merge, signoff }, { items }) {
  // `design`: an attended design, when item.fields.designMode === 'attended'
  // each round, until a send-back budget in Constraints is used up:
  //   `build/<n>`, continuing `build/<n-1>`, with the findings that sent the item back
  //   file each open item the build found, as kind `idea`
  //   at once: `run-review/<n>` then `review/<n>` on its raw result, and `verify/<n>`
  //     `changes-requested` and a verify's `failed` send back, with their findings
  //   `merge/<n>`, with the head that `review/<n>` passed and `verify/<n>` covered
  //     `repair` and `stale` send back
  //     `needs-signoff` starts `signoff/<n>`; `approved` starts `merge/<n>/signed`, with the
  //       approved head as `signedOffHead`; `changes-requested` sends back
  // end('merged'), or hold with the outcome's name
}
```

Each line of the rules file that the deployment replaces has one place in this shape:

| Rules file                            | Becomes                                                              |
| ------------------------------------- | -------------------------------------------------------------------- |
| `maxAttempts`, `again`, `timeoutMinutes` | the recipe's `attempts`, `again` and `timeoutMinutes`              |
| `{ to: build, max: 3, resume: true }` | a loop bound in the flow, and `continues` on the next build's start  |
| `skipWhen: [{ designMode: agent }]`   | an `if` on the item's fields                                         |
| `{ hold: reason }`, `end`             | `hold(reason)`, `end(reason)`                                        |
| `merge.signoff` path rules            | the merge job's settings, `needs-signoff`, and the `signoff` step    |
| the skills pin and `sleep`            | the `agent-session` worker's settings in the deployment              |

### What a run records for a rerun

```ts
// @boxxy/worker-atc puts these keys in the `recorded` bag of a start, which dispatch defines
{ repo: 'acme/widgets', startCommit: '9f2c…', imageDigest: 'sha256:…' }
// `startCommit`: the commit the workspace was cloned at
// `imageDigest`: left out when the worker host reports none
```

The branch tip at the end of a build is the `head` of its `built` outcome. When a try reruns a past
run, [dispatch](./dispatch.md) passes the worker that run's bag, and the worker starts the session
from it.

### The try target

In the server's configuration, the owner names a scratch repo for each repo a try may write for,
and one agent whose credential reaches the scratch repos alone. A deployment cannot set either, so
a draft cannot widen its own reach:

```ts
// the server's configuration, read at start-up
{ software: { tryTargets: { 'acme/widgets': 'acme/widgets-scratch' }, tryAgent: 'boxxy-try' } }
```

Each write uses one identity, and the server's configuration holds or scopes every one:

- **A push by an agent session.** For a live item, the credential of the agent the recipe names.
  On a draft, the try agent's credential. A credential broker outside boxxy gives a session its
  credential by the agent's name.
- **A posted review, a merge, and a read of a pull request.** For a live item, the forge's
  installation token. On a draft, a second forge token scoped to the scratch repos. The server
  builds one `Forge` adapter with each token, and gives a job the scratch one for an item on a
  draft.

## Constraints

- The kit, the engine, dispatch, the model, the contract and the store never name a pull request, a
  review, a merge or a forge.
- When an agent's value fails the step's schema, the server records nothing and returns every
  schema issue.
- Only the session of an attempt can finish that attempt. A second call with the same outcome and
  value answers `recorded` again and changes nothing.
- The review job passes a pull request only when the gate's reading covers the pull request's
  current head. A reading for another head ends the run `failed`.
- The first review of an item is a full review. Each later review checks only the answers to the
  open findings.
- The merge job merges only when the pull request's head equals both `reviewedHead` and
  `verifiedHead`, the pull request has no conflict, and every required check is green at that
  head. A head that differs from either ends the run `stale`.
- The flow starts each merge under its own key: `merge/<n>` in round `n`, and `merge/<n>/signed`
  after that round's sign-off. A round has one sign-off at most, since only a build moves the head.
- The required checks are the union of the merge job's `checks` and the base branch's required
  checks.
- When a sign-off rule's paths match the changed paths, or the forge cut the changed paths short,
  the merge ends `needs-signoff` unless `signedOffHead` is the current head.
- An approval covers one head. After a push, the merge ends `needs-signoff` again.
- The merge job refuses a pull request in a repo that the item's fields do not name, and the run
  ends `blocked`.
- The flow files a build's open items as kind `idea`, and the `idea` flow files an item of the
  kind an `accepted` triage set. Each filing's key is made from the filing item's key, so a second
  evaluation files none twice.
- Each send-back cause has its own count of 3: a review's `changes-requested`, a verify's `failed`,
  a merge's `repair`, a merge's `stale`, and a sign-off's `changes-requested`. The fourth holds the
  item with `rounds used up`.
- On a draft, the `agent-session` worker starts only the try agent, whatever agent the recipe
  names, and points the workspace's remote at the scratch repo of the item's repo.
- A `ReviewGate` adapter holds no credential, and posts only through the `Forge` it is given.
- On a draft, the merge job and the review job hold only the scratch `Forge`. They refuse a pull
  request outside the scratch repos in `tryTargets`, and the run ends `blocked`.
- A worker reads the scratch repo and the try agent from the server's configuration, and never
  from a deployment, an item or a run's input.
- The software plug-in's workers have a try target for a repo only when `tryTargets` names it. With
  none, [dispatch](./dispatch.md) refuses the attempt before a worker starts.
- The server refuses to start when `tryAgent` is not scoped, in its agent scoping, to the scratch
  repos alone, or when a scratch repo is also a key of `tryTargets`.

## Decisions

- **The forge, the review tool and the verify tool are ports of the software plug-in.** The core
  has no port for any of them. [0005](../../decisions/0005-the-core-stays-generic.md)
- **A typed outcome replaces the close-out.** An agent sends a value that fits the step's schema,
  and the flow reads it as data.
- **An agent never decides a merge.** The merge job applies one pure rule to what the forge
  reports.
- **A try pushes to a scratch repo that the server's configuration names.** No forge credential
  can be limited to a branch pattern, so the boundary is the repo. A draft is unreviewed code, so
  a draft never decides where a try writes.
- **The server's agent scoping picks the try agent,** as it picks the agent that gets a review's
  read-only token. [0019](../../decisions/0019-credential-scope-in-server-config.md)

## Designer's calls and assumptions

- **A review is two steps.** `run-review` is an agent session that runs the review tool, and
  `review` is a job that checks and posts the result with keys that only the server holds. The
  option turned down is one step whose worker does both: that worker would need the software
  plug-in to import the worker host's plug-in, which the layout forbids.
- **The ports are a lib of their own,** since a plug-in and an adapter may each import a lib and
  never each other. The option turned down is ports inside `@boxxy/software`.
- **Verify stays an agent session.** The agent drives the real app, and the `Verifier` port only
  reads the verdict it recorded. The option turned down is a `verify-run` job worker.
- **A person's send-back is an outcome of `signoff`.** The merge step has no `changes-requested`
  outcome, since the merge no longer reads the owner's verdict from the forge.
- **Triage files a new item of the kind it set.** An item's kind is fixed when it is filed, since
  the kind picks the flow. The option turned down is a flow that changes its own item's kind.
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

## Builder decides

- The names of internal functions and files, and how the steps are split across files.
- The fields of each step's input and outcomes beyond those shown, taken from the close-out schemas
  the steps replace.
- How the flow makes a key for a filed open item from its title.
- The wording of each prompt template and each hold reason.

## Out of scope

- A merge queue or a merge train. Each item merges alone, and a conflict goes back to the build.
- A sleep until the account's usage limit resets: [dispatch](./dispatch.md) fails that attempt.
- A try copied at a run whose input names a live pull request, such as a review, a merge or a
  sign-off: [developing a deployment](./dev-loop.md) refuses it.
- How a run gets a seat and how a person answers: [dispatch](./dispatch.md). How a flow is
  evaluated, and what an item stores: [the engine](./engine.md).
- The facts each attempt emits: [the record](./record.md).
- Drafts, the plan and the try: [developing a deployment](./dev-loop.md).

## Open questions

- **For the owner: how do many pull requests a day land?** The options are a train built as a step
  and a worker in this plug-in, or the forge's own merge queue behind the merge job. Until then,
  each item merges alone, and a conflict sends it back to its build.
- **For the owner: which repos get a scratch repo first?** The scratch repos, the scratch forge
  token and the try agent's entry are set up outside boxxy. Until then, `tryTargets` is empty and
  no software step can be tried, since `agent-session` is a write worker. Tests and the plan work.
