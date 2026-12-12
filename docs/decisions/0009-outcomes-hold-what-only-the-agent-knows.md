# 0009: A step's typed outcome holds what only the agent knows

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

At the end of a run, the agent returns one of the typed outcomes declared for that step. The
agent includes only facts it alone knows. When the agent reports a pull request, it gives the
head commit from its push.

The flow reads the outcome as data. It takes token usage, timing, versions, and the starting
commit from the run record.

## Why

The flow can branch on typed fields without interpreting the agent's prose. It can link the next
step to the exact commit the agent reported, even if the pull request's head changes. The flow
uses values that boxxy measures or records directly to avoid transcription errors.

Read [Flow replay](../architecture/work/flow-replay.md) to see how a flow reuses recorded results.

## Rejected alternatives

| Option                                                                   | Why not                                                                         |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Send a typed report alongside the run result                            | The server read both reports. The flow could read neither as data.              |
| Use Entire's checkpoint fields unchanged                                 | The flow would have to interpret free text in `intent` and `learnings`.         |
| Ask the agent to repeat the starting commit, CI results, and token usage | Boxxy or the service that measured those facts can supply them directly.        |
| Use one outcome shape for every step                                     | The flow needs different facts from the agent for reviews, builds, and designs. |
