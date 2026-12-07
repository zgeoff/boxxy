# boxxy design

- **Decision records:** [0001](../../decisions/0001-claims-live-in-the-boxxy-store.md),
  [0005](../../decisions/0005-the-core-stays-generic.md),
  [0013](../../decisions/0013-one-write-path-per-fact.md), [0015](../../decisions/0015-stack.md),
  [0016](../../decisions/0016-layout.md),
  [0019](../../decisions/0019-credential-scope-in-server-config.md)

boxxy queues work for a fleet of agents, runs it, and records what each piece of work cost. In this
design, boxxy is rebuilt around a small core that knows nothing about software work. A plug-in
declares the steps of one kind of work, and a deployment in its own repo declares one owner's
flows, recipes and policy. With the record of every run, and the tools to try a change against
real work, the owner sees where the fleet's work is weak and changes it cheaply.

None of this design is built. The code on `main` is the system it replaces.

A builder reads the terms below, then the doc for the part they build, and builds to that doc's
Contracts and Constraints.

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
- **Plug-in:** a package of steps, workers and flows for one domain, built on the kit alone.
- **Deployment:** one owner's plug-ins, recipes, flows, kinds, sources, limits and pools, in a
  repo of its own. The server loads it from a reviewed commit.
- **Version:** one built deployment: the live commit, a draft or a challenger. Each item records
  the version it runs on.
- **Draft:** an unmerged version, loaded so that chosen items can run on it.
- **The record:** the ordered facts boxxy emits about every item and run, for any consumer.

## Design docs

| Doc                                      | Covers                                                                        |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| [The kit](./kit.md)                      | the `define*` functions, the flow's handles, and the check of a deployment    |
| [The engine](./engine.md)                | how a flow is evaluated, what is stored per item, versions, and the explorer  |
| [Dispatch](./dispatch.md)                | the claim, limits and pools, the worker port, attempts, questions and cancels |
| [The record](./record.md)                | the facts boxxy emits, their order, and what a consumer may rely on           |
| [Developing a deployment](./dev-loop.md) | the build, drafts, the plan, a try, `why`, and the generated CLI              |
| [The software plug-in](./software.md)    | the steps, workers and flows for software work, and the forge                 |

## Packages

The rebuild adds one kind of folder, `plugins/`, beside the kinds [the
layout](../../architecture/repo/layout.md) defines.

```text
apps/      server · cli            load a deployment; know no step
libs/      kit                     the define* functions and the check
           engine                  evaluates a flow over a history; the explorer
           model                   rewritten: item, run, attempt, history, seat, fact
           contract                rewritten: the API, with the CLI generated from it
           software-ports          the forge, review gate and verifier ports
           content-hash · prompt-template
modules/   dispatch                the claim, the attempt machine, stored evaluations, the outbox
           planning                pools and levers
           rules                   becomes the deployment loader
adapters/  store-sqlite · auth-oauth · caller-proof-imp · notifier-atc · git-subprocess
           bundler-bun             builds a deployment's sources into one bundle
           forge-github · review-noslop · verifier-wringer
plugins/   software                the steps, flows and job workers of software work
           worker-atc              the agent-session worker; moved from adapters/
packages/  testing                 history fixtures, and the engine's evaluate
           pepys                   reads the record
```

`modules/closeout` is removed, and what it holds becomes the software plug-in's steps.
`modules/train` is removed too, because a merge train is out of scope for
[the software plug-in](./software.md).

- `@boxxy/kit` and `@boxxy/engine` are pure libs: neither reads a file, a clock or the store.
- A plug-in imports libs and its own outside libraries. It imports no module, no adapter, no app and
  no other plug-in.
- No module, lib or adapter imports a plug-in. Only the server names a plug-in, in the list of
  plug-ins it ships.
- An adapter for a port of the software plug-in imports the port from `@boxxy/software-ports`, and
  the server passes the adapter to the plug-in.
- `@boxxy/testing` imports libs only. The repo's own in-memory store and scripted worker are test
  helpers, and are not published.
- A deployment repo installs `@boxxy/kit`, `@boxxy/testing`, `@boxxy/software` and
  `@boxxy/worker-atc`, so each is published, with the libs each one imports.

## Build order

- The first version starts from an empty store. `@boxxy/model` is rewritten in place, and each old
  package that used the old types is deleted in the same change, because the old server is not kept
  running beside the rebuild.
- The engine's build includes the refresh loop and the tables that hold an item's evaluation and
  its wanted runs. Dispatch's build includes the claim and every other table.
- The explorer is not built in the first version.

## Decisions

- **The core stays generic.** A need of one kind of work goes into a plug-in or a deployment, never
  into the core. [0005](../../decisions/0005-the-core-stays-generic.md)
- **boxxy keeps its own engine.** A flow is re-evaluated from stored history, and boxxy adopts no
  durable execution engine, because the queue and the history are its own job.
- **The deployment is a repo of its own,** loaded live from a reviewed commit, so a change to a
  flow, a recipe or a policy needs no server deploy.
- **Policy stays data.** Limits and pools are lists, not code.
- **boxxy hosts no agent, holds no agent's credential and stores no telemetry.** A worker host runs
  each agent, a credential broker gives each agent session its secrets, and consumers of the record
  store the telemetry. The software plug-in's forge holds its own token, from the server's
  configuration. [0019](../../decisions/0019-credential-scope-in-server-config.md)
- **Prompts, skills, memory and decision records live outside boxxy.** boxxy passes them to a run
  by version, and records which versions each attempt ran with.
- **The first version carries one software item from filed to merged,** through agent sessions as
  the worker host runs them today, with the record complete and with drafts, the plan and the try.
  Sources, a second agent harness and the explorer come after: the first version exercises a flow
  through fixtures, the plan and tries. Drafts and tries wait on the open question in
  [the engine](./engine.md#open-questions) about the evaluator's network. boxxy gives no verdict on
  an experiment: the record holds the data, and judging it is a consumer's job.
