# boxxy design

- **Decision records:** [0001](../../decisions/0001-claims-live-in-the-boxxy-store.md),
  [0005](../../decisions/0005-the-core-stays-generic.md),
  [0013](../../decisions/0013-one-write-path-per-fact.md), [0015](../../decisions/0015-stack.md),
  [0016](../../decisions/0016-layout.md),
  [0019](../../decisions/0019-credential-scope-in-server-config.md)

boxxy queues work for a fleet of agents, runs it, and records what each piece of work cost. In this
design, boxxy is rebuilt around a small core that knows no kind of work. A deployment in its own
repo declares one owner's steps, flows, recipes and policy, and the owner's server install picks
the plug-ins and adapters that reach outside systems. With the record of every run, and the tools
to try a change against real work, the owner sees where the fleet's work is weak and changes it
cheaply.

None of this design is built. The code on `main` is the system it replaces.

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
```

## Terms

- **Item:** one piece of work, with a kind, a title, a body and fields.
- **Step:** a published contract for one unit of work: a name, an input and one output per outcome.
- **Run:** one execution of a step for an item, under a key the flow chose.
- **Attempt:** one try at a run by a worker. A run that fails gets another attempt.
- **Recipe:** one way to run a step: a worker, its settings, its attempts and its timeout.
- **Worker:** what runs an attempt: an agent session, a job in the server, a person, a timer.
- **Flow:** a pure function from an item and its history to the runs it wants, or to a hold or an
  end.
- **History:** every attempt of an item and every action a person took on it, in order.
- **Kind:** a sort of work. It picks a flow, and the recipe for each of the flow's steps.
- **Source:** what files items from outside a flow: a schedule or an event.
- **Limit and pool:** policy, as data. A limit caps the runs going at once, and a pool orders the
  runs that wait.
- **Plug-in:** a package of workers, and the steps those workers serve, for one outside system,
  built on the kit alone. The server loads it as code.
- **Deployment:** one owner's steps, recipes, flows, kinds, sources, limits and pools, in a repo of
  its own. The server loads it from a reviewed commit.
- **Server install:** the owner's entry that starts `@boxxy/server` with the plug-ins and adapters
  they pick, and the server's configuration.
- **Version:** one built deployment: the live commit, or a draft. Each item records the version it
  runs on.
- **Draft:** an unmerged version, loaded so that chosen items can run on it.
- **The record:** the ordered facts boxxy emits about every item and run, for any consumer.

## What lives where

boxxy's repo holds the core and the parts that carry next to no opinion on how the owner works. The
owner's way of working lives in two repos of their own.

| Home                        | Holds                                                                  |
| --------------------------- | ---------------------------------------------------------------------- |
| boxxy's repo, public        | the core, the kit, the testing package, the CLI and `@boxxy/server`    |
|                             | the adapters with no opinion: the store, git, the bundler, two auths   |
|                             | the `worker-process` and `forge-github` plug-ins                       |
|                             | an unpublished example deployment                                      |
| the owner's deployment repo | steps an agent runs, outcome schemas, prompts and recipes              |
|                             | flows, kinds, sources, limits and pools                                |
| the owner's server install  | the entry that composes `@boxxy/server` with the parts the owner picks |
|                             | the owner's adapters for their own tools                               |
|                             | the configuration: credentials, agent scopes, try targets, sinks       |

The owner's deployment repo holds their coding engine: triage, design, build, review, verify and
sign-off, with the review and verify tools run by agents inside their sessions.

- A deployment imports `@boxxy/kit`, `@boxxy/testing` and the plug-ins whose steps it uses, such as
  `@boxxy/forge-github` for the `merge` step.
- A step that an agent runs is a prompt and a schema, so it lives in the deployment. A step that a
  server-hosted worker runs lives in that worker's plug-in, because the worker needs the step's
  exact input.
- An agent runs a review or a verify tool inside its own session, and returns the findings or the
  verdict as the step's typed outcome. boxxy has no port for a review or a verify tool.
- How the owner's items land many pull requests a day is a choice of the owner's flows.

## Design docs

| Doc                                      | Covers                                                                        |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| [The kit](./kit.md)                      | the `define*` functions, the flow's handles, and the check of a deployment    |
| [The engine](./engine.md)                | how a flow is evaluated, what is stored per item, versions, and the explorer  |
| [Dispatch](./dispatch.md)                | the claim, limits and pools, the worker port, attempts, questions and cancels |
| [The record](./record.md)                | the facts boxxy emits, their order, and what a consumer may rely on           |
| [Developing a deployment](./dev-loop.md) | the build, drafts, the plan, a try, `why`, and the generated CLI              |
| [Plug-ins](./plugins.md)                 | `worker-process`, `forge-github`, and how an install composes the server      |

## Packages

The rebuild adds two kinds of folder, `plugins/` and `examples/`, beside the kinds
[the layout](../../architecture/repo/layout.md) defines.

```text
apps/      server                  published as a library; its default entry wires boxxy's parts
           cli                     generated from the contract
libs/      kit                     the define* functions and the check
           engine                  evaluates a flow over a history; the explorer
           model                   rewritten: item, run, attempt, history, seat, fact
           contract                rewritten: the API, with the CLI generated from it
           content-hash · prompt-template
modules/   dispatch                the claim, the attempt machine, stored evaluations, the outbox
           planning                pools and levers
           rules                   becomes the deployment loader
adapters/  store-sqlite · git-subprocess
           bundler-bun             builds a deployment's sources into one bundle
           auth-oauth              the OAuth door for the MCP endpoint
           auth-token              a plain token that needs nothing outside the server
plugins/   worker-process          runs each agent session as a local process
           forge-github            the Forge port, the merge step and the merge job
packages/  testing                 history fixtures, and the engine's evaluate
examples/  deployment              an unpublished deployment of invented steps on worker-process
```

These packages are removed: `modules/closeout`, `modules/train`, `adapters/review-noslop`,
`adapters/verifier-wringer`, `adapters/worker-atc`, `adapters/notifier-atc`,
`adapters/caller-proof-imp` and `packages/pepys`. What closeout held becomes typed outcomes of the
steps in a deployment.

- `@boxxy/kit` and `@boxxy/engine` are pure libs: neither reads a file, a clock or the store.
- A plug-in imports libs and its own outside libraries. It imports no module, no adapter, no app and
  no other plug-in.
- No module, lib or adapter imports a plug-in. Only a server entry names a plug-in.
- `@boxxy/testing` imports libs only. The repo's own in-memory store and scripted worker are test
  helpers, and are not published.
- `@boxxy/kit`, `@boxxy/testing`, `@boxxy/server`, `@boxxy/worker-process` and
  `@boxxy/forge-github` are published, with the libs and modules each one imports.
- The example deployment imports what a deployment in another repo imports, and nothing more. The
  tests and the verify journeys drive it.

## Build order

- The first version starts from an empty store. `@boxxy/model` is rewritten in place, and each old
  package that used the old types is deleted in the same change, because the old server is not kept
  running beside the rebuild.
- The engine's build includes the refresh loop and the tables that hold an item's evaluation and
  its wanted runs. Dispatch's build includes the claim and every other table.
- The explorer is not built in the first version.

## Decisions

- **The core stays generic.** A need of one kind of work goes into a deployment or a plug-in, never
  into the core. [0005](../../decisions/0005-the-core-stays-generic.md)
- **boxxy's repo carries no owner's way of working.** Steps an agent runs, flows and policy live in
  the owner's deployment repo. The owner's own tools reach boxxy through adapters and plug-ins that
  the owner's server install picks. The same core then runs any owner's work with other parts.
- **boxxy keeps its own engine.** A flow is re-evaluated from stored history, and boxxy adopts no
  durable execution engine, because the queue and the history are its own job.
- **The deployment is a repo of its own,** loaded live from a reviewed commit, so a change to a
  flow, a recipe or a policy needs no server deploy.
- **Policy stays data.** Limits and pools are lists, not code.
- **The core hosts no agent, holds no agent's credential and stores no telemetry.** A worker
  plug-in runs each agent, a credential broker or the server install's configuration gives each
  agent its secrets, and consumers of the record store the telemetry. A forge plug-in holds its
  own token, from the server's configuration.
  [0019](../../decisions/0019-credential-scope-in-server-config.md)
- **Prompts, skills, memory and decision records live outside boxxy.** boxxy passes them to a run
  by version, and records which versions each attempt ran with.
- **The first version carries one item of the example deployment, and one of the owner's items,
  from filed to merged,** with the record complete and with drafts, the plan and the try. Sources,
  the explorer and experiments come after: the first version exercises a flow through fixtures, the
  plan and tries. Drafts and tries wait on the open question in
  [the engine](./engine.md#open-questions) about the evaluator's network. boxxy gives no verdict on
  an experiment: the record holds the data, and judging it is a consumer's job.

## Open questions

- **For the owner: where do the adapters for the owner's own tools live?** These are the worker
  host for atc, the caller proof for imp, the notifier through atc, and the consumer that sends the
  record to pepys. The lean is that each tool's own repo publishes its boxxy adapter, because the
  adapter changes when that tool's API changes. Until then, the design names them only as the
  owner's adapters in the owner's server install, and boxxy's repo holds none of them.
