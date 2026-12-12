# 0016: The workspace layout

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

Organize boxxy into apps, domain modules, adapters, shared libraries, plug-ins, packages for external
deployments, and example deployments. Enforce dependency rules by package role. Keep I/O out of
domain modules and shared libraries.

Keep each owner's steps, workflows, policies, and tool integrations in their deployment. Load each
owner's server-side integrations through their server installation.

## Why

- Contributors can change how boxxy talks to an outside system without changing the domain rules.
- Plug-in authors can define their step contracts outside the core.
- Owners can run different workflows and use different tools with the same core.

## Rejected alternatives

| Option                        | Why not                                                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| A flat workspace              | Contributors need to enforce the boundary between the domain and its outside systems.                                           |
| Dependency zones alone        | Contributors need the same dependency rules for every package with the same role.                                               |
| Treating plug-ins as adapters | Plug-in authors would have to add their step contracts to the core because the core owns the contracts that adapters implement. |

Read the [package dependency rules](../../AGENTS.md#layout).
