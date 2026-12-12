# 0005: The core stays generic

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

Keep the kit and the shared model in the core. The shared model covers items, steps, runs, attempts
and facts. In a plug-in or a deployment, use the kit to define step names, workflows and policy for
each kind of work. Keep dispatch logic outside the item model.

## Why

- You can add or remove a workflow without changing the shared core.
- You can change how work gets assigned without changing how boxxy represents an item.

## Rejected alternatives

| Option                                                         | Why not                                                                                           |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Add a special case to the core for each need                   | Everyone who maintains the core takes on the upkeep for each kind of work.                        |
| Build software phases into the core                            | You would have to update the shared model every time you changed triage, design, build or review. |
| Express policy in a rules language with conditionals and loops | In the proposed language, you would maintain the same special cases without type checks.          |
| Put dispatch logic in the item model                           | You would have a harder time maintaining the item model with each new dispatch feature.           |
