# boxxy design

- **Decision records:** [0001](../../decisions/0001-claims-live-in-the-boxxy-store.md),
  [0005](../../decisions/0005-the-core-stays-generic.md),
  [0013](../../decisions/0013-one-write-path-per-fact.md), [0015](../../decisions/0015-stack.md),
  [0016](../../decisions/0016-layout.md),
  [0019](../../decisions/0019-credential-scope-in-server-config.md),
  [0020](../../decisions/0020-boxxy-keeps-its-own-flow-engine.md)

boxxy queues work for a fleet of agents, runs it, and records what each piece of work cost. In this
design, boxxy is rebuilt around a small core that knows no sort of work. A deployment in its own
repo declares one owner's steps, flows, recipes and policy, and the owner's server install picks
the plug-ins and adapters that reach outside systems. With the record of every run, and the tools
to try a change against real work, the owner sees where the fleet's work is weak and changes it
cheaply.

Four of the rebuild's libs are built, the engine in part. The model lib holds the fact types,
described in [the facts](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/facts.md), and the history and fact sink types. The kit holds steps,
workers, recipes, functions, processes, flows, item types, sources, limits, pools, and the plug-in
and deployment declarations, and the check of a deployment, described in
[the kit](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/kit.md). The contract lib holds the API's oRPC contract, described in
[the API contract](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/contract.md). The engine lib evaluates a flow and routes an
item, described in [the engine](../../architecture/work/flow-replay.md#flow-replay); its explorer is still unbuilt. The
engine lib also builds a deployment's files into a bundle. The versions module, the bundler on Bun
and the evaluator's child process turn the bundle into a version and evaluate it, described in
[versions and the evaluator](../../architecture/deployment/versions.md#deployment-versions). The CLI builds and checks a
deployment's working tree, and calls the server for the rest, described in
[the CLI](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/cli.md). The other packages on `main` are the
ones the rebuild keeps.

A builder reads the terms below and [what lives where](#what-lives-where), then the doc for the
part they build, and builds to that doc's Contracts and Constraints.

## Shape

```mermaid
flowchart LR
  deployment[deployment repo] -->|"bundle"| engine
  source[sources] -->|"file items"| store[(store)]
  engine -->|"wanted runs"| store
  store --> claim[the claim]
  claim -->|"limits, pools"| worker[workers]
  worker -->|"results"| store
  store -->|"history"| engine
  store -->|"outbox"| record[the record]
  record --> consumers[consumers]
  store -->|"outbox"| reporters
```

## Terms

Every design doc uses these words with these meanings. Add a new term here before a doc uses it,
and give each concept one word.

### Work and its parts

- **Item:** one piece of work, with a type, a title, a body and fields.
- **Item type:** a sort of work: a name, the schema of its items' fields, and a route. An item names
  its item type in its `type` field.
- **Route:** an item type's pure function that picks the flow for a new item, once, at filing. A
  constant `flow` is the common route, and a split between two flows for an experiment is another.
- **Step:** a published contract for one unit of work: a name, an input and one output per outcome.
- **Outcome:** one of a step's named results, such as `built` or `changes-requested`, with its
  typed value.
- **Key:** the name a flow gives one effect in one item, such as `build/2`. A key belongs to one
  effect for the life of the item: one step, one filing or one report.
- **Run:** one execution of a step for an item, under one key.
- **Attempt:** one worker's turn at a run. A run that ends with no kept result gets another
  attempt, until the recipe's attempts are used up.
- **History:** every attempt of an item, every report it sent, every message it received, and every
  action of a person that its flow reads, such as a retry, a cancel or a close, in order.
- **Fact:** one entry in the record, written in the same transaction as the change it describes.

### Flows

- **Flow:** a deterministic async function from an item and its history to the intents it has and
  its verdict. It declares its `input`, the fields it reads, which each item type routed to it must
  satisfy, and the recipe for each step and the reporter for each report. The engine runs it again
  from the top at each evaluation, and the author never sees the replay.
- **Handle:** what a flow holds for one of its steps. A flow reaches a step only through its handle.
- **Intent:** what one evaluation asks for under a key: start a run, cancel a run, file an item, or
  send a report.
- **Report:** a typed value a flow sends out under a key, for a person or an agent to read.
- **Reporter:** what delivers a report, such as to a chat channel or an agent's session. A plug-in
  hosts it.
- **Message:** a typed value a caller sends to an item, which the item's flow awaits by name.
- **Verdict:** what one evaluation says of the item: `hold` with a reason, `end` with a reason, or
  `waiting`, when the item waits on what it started.
- **Evaluation:** one run of a flow over an item's history. Its result is stored per item.
- **Evaluator:** the child process that runs a version's flows. It gets no credentials and an empty
  environment. Accept drafts on a server install only once it runs the evaluator in a sandbox
  command that denies the evaluator the network and the host's files, except the runtime, the
  system libraries the runtime loads and the install's code. The server never checks the sandbox. While an install refuses drafts, the server loads only live
  versions.
- **Wanted run:** a start intent in the stored evaluation whose state is `wanted`: no attempt
  going, and attempts left. The claim reads only wanted runs.

### Running the work

- **Recipe:** one way to run a step: a worker, its settings, its attempts and its timeout.
- **Worker:** what runs an attempt. boxxy ships an agent worker, the `proc` worker for processes
  and the kit's `fn` worker for functions. A person is never a worker.
- **Function:** one async function from a step's input to an outcome, which a plug-in declares
  with `defineFunction` and hosts in the server. A recipe runs it with `worker: fn(handle)`.
- **Claim:** the one transaction that picks a wanted run, takes its seats and writes its attempt.
- **Field bag:** the text fields of a run, such as its item's fields, `step` and `type`, that limits
  and pools match on.
- **Limit:** a cap on the runs going at once that match its filter. Each going run takes one seat in
  each limit it matches.
- **Seat:** one place in one limit. An attempt takes its seats at the claim, and gives them up when
  it settles.
- **Pool:** a filter and an order for the wanted runs it takes. The order is a sort key that the
  deployment computes from each run, such as an item field the owner sets to mark urgent work.
- **Source:** what files items from outside a flow: a schedule or an event.

### Packages and versions

- **Plug-in:** a package of workers, the steps those workers serve, and reporters, for one outside
  system, built on the kit alone. Its declaration entry goes in a deployment, and its server entry
  goes in a server install.
- **Deployment:** one owner's steps, recipes, flows, item types, sources, limits and pools, in a
  repo of its own. The server loads it from a reviewed commit.
- **Server install:** the owner's entry that starts `@boxxy/server` with the plug-ins and adapters
  they pick, and the server's configuration.
- **Version:** one built deployment: the live version, or a draft. Each item records the version it
  runs on, at filing.
- **Live version:** the version built from the deployment repo's current main commit.
- **Draft:** an unmerged version, built by the server from the files a caller puts, and loaded so
  that chosen items can run on it.
- **Try:** a throwaway item on a draft: a fresh item of an item type, or a copy of a past item's
  history.
  A try never becomes real work.
- **Try branch:** a branch under `try/<try id>/` in the real repo, the only place a try's agent
  pushes. Its pull request is a draft labelled `try`, never merges, and closes when the try ends.

### The record

- **The record:** the ordered facts boxxy emits about every item, run and attempt.
- **Outbox:** the table the facts wait in until every sink has them.
- **Sink:** an adapter that boxxy delivers facts to, in order, behind the fact sink port.
- **Consumer:** whoever reads the facts from a sink, such as a telemetry store, or an agent that
  queries one.

## What lives where

boxxy's repo holds the core and the parts that carry next to no opinion on how the owner works. The
owner's way of working lives in two repos of their own.

| Home                        | Holds                                                                  |
| --------------------------- | ---------------------------------------------------------------------- |
| boxxy's repo, public        | the core, the kit, the testing package, the CLI and `@boxxy/server`    |
|                             | the adapters with no opinion: the store, git, the bundler, and the     |
|                             | token and OAuth middleware                                             |
|                             | `worker-agent-sdk`, `worker-process`, `@boxxy/github`                  |
|                             | the JSONL sink and the JSONL reporter                                  |
|                             | an unpublished example deployment                                      |
| the owner's deployment repo | steps an agent runs, outcome schemas, prompts and recipes              |
|                             | flows, item types, sources, limits and pools                           |
|                             | the owner's plug-ins and adapters, published under the owner's scope   |
| the owner's server install  | the entry that composes `@boxxy/server` with the parts the owner picks |
|                             | the configuration: credentials, agent scopes                           |
|                             | the middleware: who each caller is, and what each may do               |

The owner's deployment repo holds their coding engine: triage, design, build, review, verify and
merge, with the review and verify tools run by agents inside their sessions, and the flows that
decide which work waits for the owner's go-ahead.

- A deployment imports `@boxxy/kit`, `@boxxy/testing` and the declaration entry of each plug-in
  whose steps or workers it uses, such as `@boxxy/github` for the `merge` step.
- The owner's plug-ins and adapters, such as the ones for atc, imp and pepys, live in the deployment
  repo beside the deployment, and publish under the owner's scope. They reach the server only when
  they are published and the server is deployed, never when a deployment commit merges.
- A step that an agent runs is a prompt and a schema, so it lives in the deployment. A step that a
  server-hosted worker runs lives in that worker's plug-in, because the worker needs the step's
  exact input.
- An agent runs a review or a verify tool inside its own session, and returns the findings or the
  verdict as the step's typed outcome. boxxy has no port for a review or a verify tool.
- How the owner's items land many pull requests a day is a choice of the owner's flows.

## Design docs

| Doc                                      | Covers                                                                        |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| [The kit](./kit.md)                      | the `define*` functions, plug-ins and their workers, and the check            |
| [Flows](./flows.md)                      | a flow, its handles, racing and cancelling, filing items, and verdicts        |
| [The engine](./engine.md)                | how a flow is evaluated, what is stored per item, and the explorer            |
| [Versions](./versions.md)                | building and storing a version, drafts, and the evaluator process             |
| [Dispatch](./dispatch.md)                | the claim, limits and pools, the worker port, attempts and cancels            |
| [Reports and messages](./messages.md)    | what a flow sends out to people, what it receives, and reporters              |
| [The record](./record.md)                | the stream of facts, its order, its sinks, and what a consumer may rely on    |
| [The facts](./facts.md)                  | each fact type, what it names, and what a consumer can join                   |
| [Developing a deployment](./dev-loop.md) | the build, drafts, the plan, a try, `why`, and the generated CLI              |
| [Plug-ins](./plugins.md)                 | the workers and plug-in boxxy ships, and composing the server                 |

## Packages

The packages below sit in the folders [the layout](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/repo/layout.md) defines,
`plugins/` and `examples/` among them.

```text
apps/      server                  published as a library; a server install calls its start function with the parts it picks
           cli                     built: generated from the contract
libs/      kit                     the define* functions (built in part) and the check
           engine                  evaluates a flow over a history; the explorer
           model                   rewritten: item, run, attempt, history, seat, fact
           contract                built: the API, with the CLI generated from it
           content-hash · prompt-template
modules/   dispatch                the claim, the attempt machine, stored evaluations, the outbox
           versions                built: the deployment loader, which keeps versions and their evaluators
adapters/  store-sqlite · git-subprocess
           bundler-bun             built: builds a deployment's sources into one bundle
           evaluator-subprocess    built: runs each version's evaluator in a child process
           auth-oauth              built: the OAuth door for the MCP endpoint, and its middleware
           auth-token              built: middleware that names a caller from a plain token
plugins/   worker-agent-sdk        built: runs each agent session through the Claude Agent SDK
           worker-process          built: runs a command in a worktree, for a plug-in that parses its output
           github                  built: the merge step, the merge job, its port and its endTry
           reporter-jsonl          built: the built-in reporter, a JSON-lines file
           sink-jsonl              built: the built-in fact sink, a JSON-lines file
packages/  testing                 history fixtures, and the engine's evaluate
examples/  deployment              built: an unpublished deployment of invented steps
```

These packages are removed: `modules/closeout`, `modules/planning`, `modules/train`, `adapters/review-noslop`,
`adapters/verifier-wringer`, `adapters/worker-atc`, `adapters/notifier-atc`,
`adapters/caller-proof-imp` and `packages/pepys`. What closeout held becomes typed outcomes of the
steps in a deployment. What planning held becomes each pool's `order`, written in the deployment. The merge code of `adapters/forge-github` moves into `@boxxy/github`, and
the adapter is removed.

- `@boxxy/kit` and `@boxxy/engine` are pure libs: neither reads a file, a clock or the store.
- A plug-in imports libs, its own outside libraries, and the two entries of a worker plug-in it
  builds on, such as `@boxxy/worker-process`. It imports no module, no adapter and no app.
- No module, lib or adapter imports a plug-in. Only a server install imports a plug-in's `/server` entry.
- `@boxxy/testing` imports libs only. The repo's own in-memory store and scripted worker are test
  helpers, and are not published.
- `@boxxy/kit`, `@boxxy/testing`, `@boxxy/server`, `@boxxy/worker-agent-sdk`,
  `@boxxy/worker-process`, `@boxxy/github`, `@boxxy/reporter-jsonl` and `@boxxy/sink-jsonl` are
  published, with the libs and modules each one imports. A plug-in is named for the system it
  connects to, and a worker for the work it runs.
- The example deployment imports what a deployment in another repo imports, and nothing more. The
  tests and the verify journeys drive it. It binds every report to `@boxxy/reporter-jsonl`'s
  `jsonl-file` reporter, and runs on the server install that the verify harness assembles: boxxy's
  own parts, the example's own plug-in, and `@boxxy/sink-jsonl` as the record's one sink.

## Build order

- The first version starts from an empty store. `@boxxy/model` is rewritten in place, and each old
  package that used the old types is deleted in the same change, because the old server is not kept
  running beside the rebuild.
- The engine is the pure `evaluate`. Dispatch owns every store table, the refresh loop and the
  stored evaluations, as well as the claim.
- The explorer is not built in the first version.

## Decisions

- **The core stays generic.** A need of one sort of work goes into a deployment or a plug-in, never
  into the core. The core is built from low-level pieces, and a later need composes them and adds no
  core feature. [0005](../../decisions/0005-the-core-stays-generic.md)
- **boxxy's repo carries no owner's way of working.** Steps an agent runs, flows and policy live in
  the owner's deployment repo. The owner's own tools reach boxxy through plug-ins and adapters that
  the owner publishes from that repo and the owner's server install picks. The same core then runs
  any owner's work with other parts.
- **A worker is anything that turns a step's input into one of its outcomes.** An agent is one
  sort. A worker exists to touch the outside world; routing on a step's input is flow code. boxxy
  ships an agent SDK worker, the `proc` worker for processes and the `fn` worker for functions, and a recipe picks
  which one runs a step.
- **boxxy keeps its own engine.** A flow is re-evaluated from stored history, and boxxy adopts no
  durable execution engine, because the queue and the history are its own job. An agent's own loop
  of turns and tool calls belongs to its worker.
  [0020](../../decisions/0020-boxxy-keeps-its-own-flow-engine.md)
- **Flows are plain async functions.** The engine owns every promise a handle returns, and the
  evaluator is the sandbox, so a flow reads like ordinary code.
- **The deployment is a repo of its own,** loaded live from a reviewed commit, so a change to a
  flow, a recipe or a policy needs no server deploy.
- **Policy stays data.** Limits and pools are lists, not code.
- **The core hosts no agent, holds no agent's credential and stores no telemetry.** A worker
  plug-in runs each agent, a credential broker or the server install's configuration gives each
  agent its secrets, and consumers of the record store the telemetry. A plug-in such as
  `@boxxy/github` mints its own token with the App key from the server's configuration.
  [0019](../../decisions/0019-credential-scope-in-server-config.md)
- **Prompts, skills, memory and decision records live outside boxxy.** boxxy passes them to a run
  by version, and records which versions each attempt ran with.
- **The first version carries one item of the example deployment from filed to its end, on boxxy's built-ins and the example's own plug-in:** `worker-process`, `@boxxy/sink-jsonl` for the record and `@boxxy/reporter-jsonl` for the reports. `@boxxy/github`'s merge is proven on the owner's first real item, which the deployment's own build runs. The record is complete, with drafts, the plan and the try. boxxy ships a built-in
  for each kind of part an owner fills with their own tools, so the core is proven before any
  owner's deployment runs on it. The example deployment's flows await `build.start(...)`, race runs
  with `first`, and file and await child items. Sources and the explorer come after: the first
  version exercises a flow through fixtures, the plan and tries. Accept drafts, and so tries, on a server install only once its [sandbox command](../../architecture/deployment/evaluator-isolation.md#the-sandbox-command) denies each evaluator the network and the host's files.
- **Trying a change costs the owner next to no effort.** One draft put and one try run a changed
  flow, recipe or prompt on real work beside the live version. Running many trials at once is not a
  goal of the first version, and nothing in the design blocks it. boxxy gives no verdict on a trial:
  the record holds the data, and judging it is a consumer's job.
- **A step's contract and the record are the two published contracts, and both only grow.** A
  change of a step's meaning takes a new step name; a change of a fact's meaning takes a new fact
  type.
- **The record's reader is an agent.** The record keeps complete raw facts with documented meanings,
  joinable by id, and boxxy builds no views over them. A view of the system, such as a drawn flow
  or a board of live items, is out of scope; the contract serves an item's history and the
  explorer's paths, so a viewer can be built later as one more consumer.
