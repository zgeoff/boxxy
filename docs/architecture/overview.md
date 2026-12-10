# boxxy's architecture

These docs describe the parts of boxxy that are built. boxxy is being rebuilt to the
[boxxy design](../design/boxxy/README.md), and each part moves from the design into a doc here once
its code is on `main`. Start with the part you're changing, and read the repo docs before you add a
package.

## The data

A fact says one thing that happened to an item, a run, an attempt or a deployment version. Read
[the facts](./facts.md) for the fact types, their published schemas, and the rules that keep a
consumer on an older version working. Read the [record design](../design/boxxy/record.md) for the
stream of facts and its delivery to consumers.

## The API

Every command a person or an agent runs is one procedure in boxxy's API contract. Read
[the API contract](./contract.md) for how procedures are named, what each one's effect means, and
the errors a call can answer.

The server serves the contract behind the server install's middleware, which names each caller. Read
[the server](./server.md) for what refuses a call, what the server records for a refusal, and what
the server starts with its plug-ins.

boxxy's own sink and reporter are plug-ins that append each fact and each report to a JSON-lines
file. Read [the JSONL sink and reporter](./jsonl-plugins.md) for what each line holds and when a
line repeats.

The GitHub plug-in merges a pull request for a flow, only at the heads the flow names and only once
every required check is green there. Read [the GitHub plug-in](./github-plugin.md) for the merge
rule and where the job refuses to write.

boxxy's agent worker is a plug-in that runs each agent attempt as a Claude Code session in a git
worktree of its own. Read [the SDK worker](./worker-agent-sdk.md) for an agent's scope, the
workspace it keeps, and how it counts a resumed session's usage.

boxxy's process worker is a plug-in that runs a step as one command in a folder of its own, a git
worktree of the run's repo when it names one. It passes the folder, the exit code and the output to
the `outcome` callback that the tool's plug-in gives. Read [the process worker](./worker-process.md)
for the command's environment, `stop` and usage.

The `boxxy` command is generated from that contract. It builds and checks a deployment's working
tree without a server, and calls the server for every other command. Read [the CLI](./cli.md) for
what the local check skips, which files the CLI reads, and the exit code of each error family.

## Declarations

A plug-in declares its steps, workers, recipes, functions, processes, flows, item types and sources
with the kit. A deployment declares its own steps, recipes, flows, item types and sources, its
limits and pools, and the plug-ins it gathers, and takes every worker from those plug-ins. Read
[the kit](./kit.md) for what the types refuse, what the check faults, and how a recipe runs a
function or a process.

## Evaluation

The engine replays an item's flow against the item's history, and gives the runs the item wants and
its verdict. Read [the engine](./engine.md) for how a key binds to one effect, how a run's result
and its attempts come from the history, and when an item holds.

A deployment's own tests drive its flows through the engine with history fixtures. Read
[flow tests](./flow-tests.md) for what a fixture checks and how a pulled history loads.

In the server, a flow runs only in an evaluator, a child process that loads one version's bundle.
Read [versions and the evaluator](./versions.md) for how source files become a version, what a
bundle may import, and what keeps an evaluation the same from one request to the next.

## Dispatch

Dispatch stores each item's evaluation with the runs it wants, and claims the next run under the
deployment's limits and pools. Read [dispatch](./dispatch.md) for how a run gets its pool and sort
key, how the claim walks the pools, and the store that holds both. Read
[items and the refresh loop](./items.md) for how an item is filed, routed and ended, and how the
refresh loop keeps each item's evaluation fresh.

## The repo

- [Layout](./repo/layout.md) covers the packages, which package may import which, and where a file
  goes.
- [Tech stack](./repo/tech-stack.md) covers the libraries and the repo's setup files.
- [How boxxy ships](./repo/release.md) covers the npm release of every `@boxxy/*` package at one
  version.
- [Verify maps](./repo/verify-maps.md) covers what a verify verdict proves.
