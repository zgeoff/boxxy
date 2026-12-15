# 0005: The core stays generic

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

Keep the kit in the core, along with the shared model for items, steps, runs, attempts and facts.
Use the kit in a plug-in or a deployment to define step names, workflows and policy for each kind
of work. Keep dispatch logic outside the item model.

## Why

- You can add or remove a workflow without changing the shared core.
- You can change how work gets assigned without changing how boxxy represents an item.

## Rejected alternatives

| Option                                                         | Why not                                                                                           |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Add a special case to the core for each need                   | Everyone who maintains the core would have to maintain the special cases for each kind of work.   |
| Build software phases into the core                            | You would have to update the shared model every time you changed triage, design, build or review. |
| Express policy in a rules language with conditionals and loops | In the proposed language, you would maintain the same special cases without type checks.          |
| Put dispatch logic in the item model                           | You would find the item model harder to maintain with each new dispatch feature.                  |

Read [how boxxy runs work](../architecture/overview.md).
