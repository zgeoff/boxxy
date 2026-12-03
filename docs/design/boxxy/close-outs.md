# Close-outs

A close-out is the typed outcome of an attempt. [Close-outs](../../architecture/work/close-outs.md)
covers the built phase kinds, their parsers and their settles. This design holds the close-out
constraints and the derived facts that are not built yet.

## Close-out constraints not built yet

Each phase kind declares its own close-out type in the registry ([rules](./rules.md)). These
constraints apply to the kinds and fields the design names:

| Phase kind | Close-out constraint |
| --- | --- |
| triage | carries a typed `size`, which cohort keys and the [forecast](./planning.md#forecast-proposed) read |
| contract | files a draft `core.decision` for the [sign-off gate](./core-model.md#gates-and-sign-offs) |
| `plan.judge` | ends the strand with an override (pin, admit or lift) or a defer ([planning](./planning.md#the-judgement-pool)) |

## Derived from facts

boxxy never asks the agent for these, because a fact will record each one:

| What | Source fact |
| --- | --- |
| changes the attempt saw | the notify, restart, cancel and ignore facts ([core model](./core-model.md#changes-while-an-attempt-runs)) |
| owner attention | atc's event trail |

Late outcomes, such as a revert or an escaped defect, attach to the attempt as new facts and never
change its close-out.
