# 0009: A step's typed outcome holds what only the agent knows

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

Declare the outcome schemas for agent steps in the deployment. The agent returns one outcome
with facts only the agent knows. If the outcome fails validation, the server returns all schema
issues and keeps no outcome.

In the flow, read token usage, timing, versions and the starting commit from the record. File
each follow-up from the outcome under a key so replay never files it twice.

## Why

In a flow, you can branch on typed fields without interpreting the agent's prose. Use values
that boxxy measures or records directly to avoid transcription errors.

Read [Flow replay](../architecture/work/flow-replay.md) to see how a flow reuses recorded results.

## Rejected alternatives

| Option                                                                   | Why not                                                                         |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Send a typed report alongside the run result                            | The server read both reports. The flow could read neither as data.              |
| Use Entire's checkpoint fields unchanged                                 | The flow would have to interpret free text in `intent` and `learnings`.         |
| Ask the agent to repeat the starting commit, CI results, and token usage | Boxxy or the service that measured those facts can supply them directly.        |
| Use one outcome shape for every step                                     | The flow needs different facts from the agent for reviews, builds, and designs. |
| File retrospectives as backlog items | Retrospectives pile up in the backlog. Name what should change to turn a finding into a proposal. |
| Let agents set item status | Boxxy derives item state from history. |
