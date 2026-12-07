# boxxy design

- **Decision records:** [0005](../../decisions/0005-the-core-stays-generic.md),
  [0015](../../decisions/0015-stack.md), [0016](../../decisions/0016-layout.md)

boxxy queues work for a fleet of agents, runs it, and records what each piece of work cost. This
design rebuilds it around a small core that knows nothing about software work. A plug-in declares
the steps of one kind of work, and a deployment in its own repo declares one owner's flows,
recipes and policy. The record of every run, and the tools to try a change against real work, let
the owner see where the factory is weak and change it cheaply.

None of this design is built. The code on `main` is the system it replaces.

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
- **Version:** one loaded deployment commit. Each item records the version it runs on.
- **Draft:** an unmerged version, loaded so that chosen items can run on it.
- **The record:** the ordered facts boxxy emits about every item and run, for any consumer.

## Design docs

| Doc                                    | Covers                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------- |
| [The kit](./kit.md)                    | the `define*` functions, the flow's handles, and the deployment check                 |
| [The engine](./engine.md)              | how a flow is evaluated, what is stored per item, versions, and the explorer          |
| [Dispatch](./dispatch.md)              | the claim, limits and pools, the worker port, attempts, questions and cancels         |
| [The record](./record.md)              | the facts boxxy emits, their order, and what a consumer may rely on                   |
| [Developing a deployment](./dev-loop.md) | the build, drafts, the plan, a try, `why`, and the CLI generated from the contract  |
| [The software plug-in](./software.md)  | the steps, workers and flows for software work, and the forge                         |

## Packages

The rebuild adds one kind of folder, `plugins/`, beside the kinds
[the layout](../../architecture/repo/layout.md) defines.

```text
apps/      server · cli            load a deployment; know no step
libs/      kit                     new: the define* functions and the check
           model                   rewritten: item, run, attempt, history, seat, fact
           contract                rewritten: the API, with the CLI generated from it
           content-hash · prompt-template
modules/   engine                  new: evaluates a flow, stores what it wants
           dispatch                the claim, the attempt machine, readings, the outbox
           planning                pools and levers
           rules                   becomes the deployment loader
adapters/  store-sqlite · auth-oauth · caller-proof-imp · notifier-atc · git-subprocess
plugins/   software                new: the steps and flows of software work
           worker-atc · forge-github · review-noslop · verify-wringer    moved from adapters/
packages/  testing                 new: in-memory store, scripted worker, explorer
           pepys                   reads the new record
```

`modules/closeout` and `modules/train` are removed. What they hold moves into the software plug-in
as steps.

- A plug-in imports the kit, libs and its own outside libraries. It imports no module, no app and
  no other plug-in.
- No module, lib or adapter imports a plug-in. Only the server names a plug-in, in the list of
  plug-ins it ships.
- `@boxxy/kit` and `@boxxy/testing` are published, since a deployment repo installs them.

## Decisions

- **The core stays generic.** A need of one kind of work goes into a plug-in or a deployment, never
  into the core. [0005](../../decisions/0005-the-core-stays-generic.md)
- **boxxy keeps its own engine.** A flow is re-evaluated from stored history, and boxxy adopts no
  durable execution engine, because the queue and the history are its own job.
- **The deployment is a repo of its own,** loaded live from a reviewed commit, so a change to a
  flow, a recipe or a policy needs no server deploy.
- **Policy stays data.** Limits and pools are lists, not code.
- **boxxy hosts no agent, holds no credential and stores no telemetry.** A worker host runs each
  agent, a credential broker holds each secret, and consumers of the record store it.
- **Prompts, skills, memory and decision records live outside boxxy.** boxxy passes them to a run
  by version, and records which versions each attempt ran with.
- **The first version carries one software item from filed to merged,** through agent sessions as
  the worker host runs them today, with the record complete and with drafts, the plan and the try.
  Sources, a second agent harness and the explorer come after. boxxy gives no verdict on an
  experiment: the record holds the data, and judging it is a consumer's job.
