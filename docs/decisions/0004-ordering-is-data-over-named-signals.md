# 0004: Use the deployment's sort keys to order runs

- Date: 2026-11-04
- Updated: 2026-12-09
- Decided by: the owner
- Status: decided

## Decision

boxxy orders runs within each pool by the stored sort keys. The deployment's code supplies a
key for each run. As the owner, edit item fields to mark work urgent or defer it. In the flow,
specify when to hold the item.

## Why

The owner can change the run order by updating the deployment's policy. boxxy can claim work using
the stored keys without running deployment code.

Read how boxxy [places and claims runs](../architecture/work/scheduling.md).

## Rejected alternatives

| Option                                                                                  | Why not                                                                                |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Plug-ins that register signals and gates                                                | Developers would have to keep a broad plug-in interface stable.                        |
| A small set of planning facts with each ordering rule built into boxxy                  | Developers would have to change boxxy for each new ordering rule.                      |
| A fixed list of ordering concepts                                                       | The owner would have to define the concepts before anyone needed them in a deployment. |
| Built-in signals for expedited and oldest work, with controls to expedite or defer work | The owner would have to use boxxy's definition of urgency in every deployment.         |
