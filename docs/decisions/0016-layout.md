# 0016: The workspace layout

Date: 2026-11-04
Updated: 2026-12-08

## Decision

boxxy splits its workspace into `apps/`, `modules/`, `adapters/`, `libs/`, `plugins/` and
`packages/`. noslop and nixie use the first four, with wringer's package conventions. The
[layout doc](../architecture/repo/layout.md) gives the tree and where a helper goes, and the
[design index](../design/boxxy/README.md#packages) gives the packages of the rebuild.

- Apps are composition roots: they build the adapters and pass them to modules.
- Modules hold the domain and do no I/O. A module never imports an adapter.
- Adapters are one package per outside system, named `<port>-<system>`, such as `store-sqlite`.
- Libs hold the types, schemas and pure helpers that two or more packages use, and do no I/O.
  `@boxxy/model`, the home of every shared type, is a lib, so `@boxxy/contract` can import it. The
  kit and the engine's evaluation are libs too, so a deployed package can import them.
- Plug-ins hold the steps, workers and flows of one domain, such as software work. A plug-in imports
  libs and its own outside libraries, and no module, adapter, app or other plug-in. A module, a lib
  or an adapter never imports a plug-in. Only the server names a plug-in, in the list of plug-ins it
  ships.
- A port that a plug-in owns lives in a lib, such as `@boxxy/software-ports`. Its adapters stay in
  `adapters/`, and the server passes each one to the plug-in.
- Deployed packages are the ones another repo installs, such as `@boxxy/pepys`. A deployed
  package imports libs only.
- `turbo boundaries` tags enforce which kind may import which. `zgeoff/import-zones` pins each
  single-owner import, such as `bun:sqlite` to `adapters/store-sqlite`, and bans I/O, `Date` and
  `process` in `modules/` and `libs/`.
- Packages import each other only through `index.ts`.

## Rejected alternatives

| Option                                                           | Why not                                                                                                     |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| wringer's flat `packages/<folder>`                               | boxxy talks to several outside systems from the start: the store, atc, pepys, GitHub and capacity providers |
| atc's nested `packages/` with folder zones                       | it enforces direction with zones only, with no package-kind tags                                            |
| guards against dumping grounds: name, depth or file-count checks | dropped when the layout was signed off; the boundary tags and import zones are the enforced guards          |
| plug-ins as adapters                                             | the earlier decision: an adapter serves a port that a module owns, so each domain's steps needed a port in the core |

## Why

The core must stay pure (see [0005](./0005-the-core-stays-generic.md)), and the split makes that a
build failure instead of a review comment. noslop and nixie run this split with the same
tags, so agents that work across the repos meet one rule. A plug-in kind of its own lets the
boundary check keep every name of software work out of the modules.

## Changes

- 2026-12-08: the layout gained `plugins/`, with its import rules, and names `packages/`.
