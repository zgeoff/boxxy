# 0016: The workspace layout

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

Organize boxxy into apps, domain modules, adapters, shared libraries, plug-ins, packages for external
deployments, and example deployments. Keep I/O out of modules and shared libraries.
Apps wire adapters into modules. Modules never import adapters. Packages for external deployments
import only shared libraries. Examples follow the import rules for deployments.

Deployments import plug-in declarations, which use only the kit and zod. Server installations
import the separate `/server` entries. Plug-ins use shared libraries and their own external
dependencies. The original decision barred imports between plug-ins. Modules, libraries and
adapters never import plug-ins. Use public package entries for cross-package imports.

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

The current [package boundaries](../../turbo.json) allow plug-in-to-plug-in imports.
See also the [import zones](../../.oxlintrc.json).
