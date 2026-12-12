# 0016: The workspace layout

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

Organize boxxy into apps, domain modules, adapters, shared libraries, plug-ins, packages for external
deployments, and example deployments. Keep I/O out of modules and shared libraries.
Wire adapters into modules in the apps. Keep adapter imports out of modules. In packages for
external deployments, import only shared libraries. Follow the deployment import rules in examples.

In deployments, import plug-in declarations, which use only the kit and zod. In server
installations, import the separate `/server` entries. In plug-ins, use shared libraries and the
plug-in's own external dependencies. The owner originally barred imports between plug-ins. Keep
plug-in imports out of modules, libraries and adapters. Use public package entries for cross-package
imports.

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
| Guarding folders by name, depth or file count | Package boundaries and import zones enforce the split. |
| Treating plug-ins as adapters | Plug-in authors would have to add their step contracts to the core because the core owns the contracts that adapters implement. |

Plug-ins can now import other plug-ins under the [package boundary rules](../../turbo.json).
See also the [import zones](../../.oxlintrc.json).
