# Verify maps

Before a change to boxxy merges, an agent uses each feature the change touches against a running
boxxy, the way the owner or an agent session would. Each feature has a map in the `verify` skill:
what the feature does, its sub-features, how a user reaches it, the commands that drive it, and what
trips an agent up. The agent reads the change, decides what needs checking, drives it with
`bun verify`, and records a verdict that says in its own words what it checked and what it could not
reach. `bun verify publish` writes the verdicts into the pull request's body, for the reviewer. No
check reads a verdict: CI only lints the skill and the registry. Read this doc before you change the
harness, the registry or a map.

The `verify` skill in `.agents/skills/verify/` holds the maps and the steps of a check. `bun verify`
is built on [wringer](https://github.com/zgeoff/wringer)
([its terms](https://github.com/zgeoff/wringer/blob/main/docs/reference/terms.md)). The
[overview](../overview.md#terms) defines the boxxy terms.

## From change to report

```mermaid
flowchart LR
  agent["agent"] -->|"reads"| map["feature map"]
  agent -->|"bun verify up"| harness["harness: server, CLI, fakes"]
  agent -->|"drives the feature"| harness
  agent -->|"bun verify done"| verdict["verdict at the commit"]
  verdict -->|"bun verify publish"| body["pull request body"]
  body --> reviewer["reviewer"]
```

`bun verify done` records a verdict in `.wringer/` on the agent's machine, which git ignores: the
feature, the agent's text, the commit, and the evidence files of the commands the agent ran for that
feature. `bun verify publish` writes the report into the pull request body, with each feature's
latest verdict and how far its commit is behind the head. The verify registry, in
`apps/cli/src/test-utils/verify/`, defines the targets, commands and features that `bun verify`
knows, and sets an upload hook for the `local` target. `publish` uploads that target's evidence
files to the file host at `CLOUD_FILES_URL`, with the token in `CLOUD_FILES_TOKEN`, and links them
from the pull request. The `prod` target keeps its evidence on the agent's machine.

## The harness

`bun verify up` starts the registry's `local` target: one Bun process, the harness, in a new run
folder that wringer creates, so each `up` starts empty. The harness builds the same parts as the
CLI's end-to-end merge tests:

- the real server from the server's test composition, on a SQLite store, with the
  [example rules](../work/pipeline.md) and a local skills repo they pin;
- a fake clock, and fakes in place of the adapters for [atc](../work/sessions.md#the-atc-worker),
  [GitHub](../interfaces/github.md) and the
  [caller proof](../interfaces/api-and-auth.md#the-proven-caller);
- a fake notifier that keeps each notice it sends, and refuses one while no
  [notice session](../work/notices.md#the-registered-notice-session) is registered;
- the real ingest and query API of [pepys](../interfaces/facts-and-pepys.md), in the harness's
  process;
- the [public listener](../interfaces/api-and-auth.md#the-public-door), with its OAuth server in
  front.

When the listeners answer, the harness prints one ready line with four endpoints: `boxxy`, a
stand-in for the imp broker that routes each call to the right listener and adds the worker token;
`control`, for steps only the harness can take, such as moving the clock or running one tick;
`skills`, the skills repo; and `mcp`, the public listener. The verify CLI, its registry and the
harness live with the CLI's test helpers in `apps/cli/src/test-utils/verify/`, because they reuse
those helpers, and the test layout lets only a test or a test helper import them. The CLI's
published package leaves them out.

The harness keeps these rules:

- **Every owner and session step runs the real CLI as a process,** with `BOXXY_URL` set to the
  `boxxy` endpoint, because only a separate process exercises the CLI's entry point, HTTP client and
  stdin. Before a session's calls, the harness sets the caller the fake proof reports.
- **Time moves only when a step moves it.** The harness runs no tick, watch pass or outbox send on a
  timer; a control route moves the fake clock, then runs one of them. On a deployed server a check
  would wait for each tick, and its timestamps would differ each run.
- **A check files its own item.** The agent runs either the real CLI, through the `boxxy run`
  command, or an action, a control step the harness provides. The `file-item`, `land-item` and
  `hold-at-signoff` actions make the new item the current one, which a command names as `@current`,
  and close the items before it, so no tick claims work for an old item; `file-item-beside` keeps
  the earlier item open, for a check that needs two. Features can therefore be driven in any order
  after one `up`, and again on the same run. An item filed through the CLI itself stays open, so a
  map files such an item held, or tells the agent to close it.
- **Control steps run one at a time, in arrival order.** A route refuses a step whose state is
  wrong, and the command fails with `check-failed`. The harness never retries a step.
- **The harness reaches nothing beyond localhost.** It needs no atc, GitHub or deployed pepys, and
  no stored token. Every CLI call sets `BOXXY_SKILLS_URL`, because the session-start hook would
  otherwise fetch from GitHub.
- **The harness never sees the public listener's secret.** `bun verify up` mints a read-and-write
  service client and passes the harness only the secret's digest; the secret stays with wringer's
  supervisor, the process that owns the run, which signs in with it.

## What a map and a verdict hold

- **A map holds what an agent can observe and drive.** An exact value that only the harness gives,
  such as a count, a cost or a commit, belongs in a test: the CLI's tests run the same flows against
  the real server, and the harness's own test drives each action.
- **Each command in a map ran against the harness before the map said it.** `bun verify lint` checks
  that a map's commands parse, and never that they work, so drive a command again when you change
  it.
- **A verdict is the agent's claim.** Nothing recomputes it and nothing blocks a merge on it. The
  reviewer reads what the agent says it checked, opens the evidence, and decides.
- **A check proves boxxy's own code,** never the adapters the fakes replace. A map names what the
  harness can't reach, such as a failed notice send, so the agent says so in its verdict.
- **Each feature sits in one area,** and the index that `bun verify features` generates groups the
  features by area.

The registry's other target, `prod`, attaches to the deployed public listener for a check after a
deploy: an agent runs the reads of the public door's map there. wringer refuses each `bun verify`
write on it except `publish`, and its client holds only the read scope, so the listener refuses a
write that slips past wringer. A `prod` verdict never goes into a pull request. The public repo
holds no host name, so the agent reads the listener's origin and the client's secret from 1Password.

## The CI check

CI runs `bun run verify:lint`, which runs `bun verify lint`, with the other check scripts of each
pull request ([the tech stack](./tech-stack.md)). It fails when the registry and the skill disagree,
such as a feature with no map, a map with a command that won't parse, or a skill that has drifted
from wringer's template. It never starts boxxy and reads no verdict.

## The verify phase of a pipeline

An agent that opens a pull request in this repo follows `AGENTS.md`. The rest of this section covers
what boxxy's server does for a repo it runs work in. Inside boxxy's pipeline, the `verify` phase
grades a change between review and merge when a repo's rules put it there; the
[review and merge design](../../design/boxxy/review-and-merge.md#the-verifier) owns it.

The phase and the verifier read the report and the `verify / gate` check of a repo on a wringer
release that has a gate, any release before 0.6.0. In such a repo, each feature has a journey, a
script of commands with the values it expects, and a path map that tells the gate which changed
files touch it. This repo's own verify setup has neither a gate nor journeys, so the verifier reads
a pull request of this repo as `not-covered`.

The grader closes out `verified` or `failed` when it graded the change, so the attempt succeeds
either way and the item goes on to merge or back to build. `blocked` and `abandoned` mean it graded
nothing, so the attempt fails. A grader that ran in the builder's
[kept session](../work/sessions.md#the-kept-session) leaves that session on the item after either
graded outcome, so the next build wakes it. The grader never changes the code, so the merge reads
the head the review passed. In a repo with a gate, when a rework pushes a new head, the next grader
reruns only the journeys of features the rework touched; the others keep their verdicts.

A repo with a gate can skip the verify step once `verify / gate` passes
([step gates and skips](../work/pipeline.md#step-gates-and-skips)). Its rules file then leaves every
verdict to the verify phase, so its prompts split the work:

- The build phase writes or changes the journey, the feature file and the path map of each feature
  it adds or changes, and runs `bun verify lint`. It records no verdict and publishes no report.
- The build and rework prompts say that `verify / gate` stays red until the verify phase runs, so
  the builder leaves it red.
- Only the verify phase records verdicts and runs `bun verify publish`.

## A prod target for live checks

A [live step](../work/pipeline.md#the-live-phase-kind) checks an item's tagged acceptance lines
against the deployed system, through the repo's own verify CLI. Give the repo's live agent:

- a prod target in its verify registry, with `access: 'read-only'` and `evidence: 'local'`, which
  the agent checks with `bun verify doctor --target prod` before any line;
- a guard in each of the repo's QA scripts that writes to prod outside the verify CLI. The guard
  confines each write to a QA area and refuses any other. When a line needs a write outside the
  guards, the agent closes out `blocked` and names the write;
- its prod credentials in its own vault, which only the broker profile of its scoped agent reads
  ([who holds a credential](../work/sessions.md#who-holds-a-credential)).

## What the merge step reads

The merge step never reads the grader's outcome. In a repo with a gate, it reads the gate through
the verifier adapter, which reads the gate's check run at the pull request's head and the body's
data comment:

- `verified` when the gate's check run succeeded and the comment parses, with one verified feature
  per entry;
- `verified` with no features when the gate's check run succeeded and the body holds no report, as
  after a skipped verify step, which publishes none;
- `incomplete` when the check run failed, or the body has a data comment that doesn't parse;
- `not-covered` when the head has no gate check run that finished as passed or failed: none yet, one
  still running, or one cancelled or skipped.

An entry carries no status of its own: staleness needs a checkout, which only the gate has, so the
adapter takes the gate's result as the staleness check. Only a check run counts, never a commit
status of the gate's name, because any token that may write statuses could post one. The merge step
waits for the checks that the base branch requires, and for the gate like any other check when the
base branch's ruleset or the rules' `merge.checks` list it.

The repo owns the `verify` skill, written from wringer's template with one feature file per feature.
Only the verify CLI imports wringer ([import pins](./layout.md#import-pins)). The verifier adapter
holds its own parser of the data comment.
