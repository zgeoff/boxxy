# 0016: The workspace layout

Date: 2026-11-04
Updated: 2026-12-08

## Decision

boxxy splits its workspace into `apps/`, `modules/`, `adapters/`, `libs/`, `plugins/`, `packages/`
and `examples/`. noslop and nixie use the first four, with wringer's package conventions. For the
tree and where a helper goes, read the [layout doc](../architecture/repo/layout.md).

- Apps are composition roots: they build the adapters and pass them to modules.
- Modules hold the domain and do no I/O. A module never imports an adapter.
- Adapters are one package per outside system, named `<port>-<system>`, such as `store-sqlite`.
- Libs hold the types, schemas and pure helpers that two or more packages use, and do no I/O.
  `@boxxy/model`, the home of every shared type, is a lib, so `@boxxy/contract` can import it. The
  kit and the engine's evaluation are libs too, so a deployed package can import them.
- Plug-ins hold workers and the steps those workers serve. A plug-in is named for the system it
  connects to, such as `github`, and a worker plug-in for the kind of work it runs, such as
  `worker-agent-sdk`. A port that only a plug-in uses lives inside it, with its adapter. A plug-in
  publishes a declaration entry, which imports only the kit and zod and which a deployment
  imports, and a `/server` entry, which only a server entry imports. A plug-in imports libs and its
  own outside libraries, and no module, adapter, app or other plug-in. A module, a lib or an
  adapter never imports a plug-in.
- Deployed packages are the ones another repo installs, such as `@boxxy/testing`. A deployed
  package imports libs only.
- `examples/` holds an unpublished example deployment, which imports only what a deployment in
  another repo imports.
- boxxy's repo holds no owner's way of working. An owner's steps, flows and policy live in their
  deployment repo, beside the plug-ins and adapters for their own tools, which they publish under
  their own scope and which reach the server only through a server deploy, as the
  [design index](../design/boxxy/README.md#what-lives-where) lays out.
- `turbo boundaries` tags enforce which kind may import which. `zgeoff/import-zones` pins each
  single-owner import, such as `bun:sqlite` to `adapters/store-sqlite`, and bans I/O, `Date` and
  `process` in `modules/` and `libs/`.
- Packages import each other only through `index.ts`.

## Rejected alternatives

| Option                                                           | Why not                                                                                                             |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| wringer's flat `packages/<folder>`                               | boxxy talks to several outside systems from the start: the store, atc, pepys, GitHub and capacity providers         |
| atc's nested `packages/` with folder zones                       | it enforces direction with zones only, with no package-kind tags                                                    |
| guards against dumping grounds: name, depth or file-count checks | dropped when the layout was signed off; the boundary tags and import zones are the enforced guards                  |
| plug-ins as adapters                                             | the earlier decision: an adapter serves a port that a module owns, so each domain's steps needed a port in the core |

## Why

The core must stay pure (see [0005](./0005-the-core-stays-generic.md)), and the split makes that a
build failure instead of a review comment. noslop and nixie run this split with the same
tags, so agents that work across the repos meet one rule. With a package kind of its own for
plug-ins, the boundary check keeps every name of one outside system out of the modules. With no
owner's way of working in the repo, the same core runs any owner's work with other parts.

## Changes

- 2026-12-08: the layout gained `plugins/` and `examples/`, with their import rules, and the split
  between boxxy's repo and an owner's repos.
