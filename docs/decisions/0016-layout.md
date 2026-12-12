# 0016: The workspace layout

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

Organize boxxy into apps, domain modules, adapters, shared libraries, plug-ins, packages for external
deployments, and example deployments. Keep I/O out of modules and shared libraries. Pass adapters
from apps into modules. Keep adapter imports out of modules. Import only shared libraries in
packages for external deployments. Examples follow deployment import rules.

Import plug-in declarations in deployments and separate server entries in server installations.
Use only the kit and zod in declarations. In plug-ins, use shared libraries and the plug-in's own
external dependencies. Keep plug-in imports out of modules, libraries and adapters. Use public
entries for cross-package imports.

Plug-ins can now import one another within package boundaries. The owner originally barred those
imports.

Keep each owner's steps, workflows, policies, and tool integrations in their deployment. Load their
server-side integrations through their server installation.

## Why

- Contributors can change outside integrations without changing domain rules.
- Plug-in authors can define their step contracts outside the core.
- Owners can run different workflows and use different tools with the same core.

## Rejected alternatives

| Option                                        | Why not                                                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| A flat workspace                              | Contributors need to enforce the boundary between the domain and outside systems.                                   |
| Dependency zones alone                        | Contributors need the same dependency rules for packages with the same role.                                        |
| Guarding folders by name, depth or file count | Contributors can enforce the layout with package boundaries and import zones.                                       |
| Treating plug-ins as adapters                 | Plug-in authors would have to add step contracts to the core because it owns the contracts that adapters implement. |
