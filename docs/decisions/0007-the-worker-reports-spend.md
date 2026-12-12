# 0007: The worker reports token totals using OpenTelemetry’s names

- Date: 2026-11-04
- Updated: 2026-12-08
- Decided by: the owner
- Status: decided

## Decision

The worker reports token totals by model for each attempt it runs. boxxy publishes the totals in
the ordered record alongside the other facts for that attempt. boxxy uses OpenTelemetry’s model
usage names and includes cached tokens in the input total. Consumers read the record, store all
telemetry, and answer cost queries. boxxy keeps prompt and response text out of the record.

Read [Attempt usage](../architecture/records/attempt-usage.md) for how boxxy records usage.

## Why

From one record, consumers can see what ran, which versions the attempt used, and how many tokens
the attempt consumed.

## Rejected alternatives

| Option                                                         | Why not                                                                                                    |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Join the agents’ OpenTelemetry logs to attempts by session ID. | Consumers would need a second stream to find how many tokens an attempt used.                             |
| Read past session logs once.                                   | Consumers would miss later attempts.                                                                       |
| Read token usage from hooks.                                   | In December 2026, the hook payloads lacked token totals.                                                   |
| Use transcripts as the main source.                            | boxxy would have to extract token counts from text. The worker can report those counts as structured data. |
| Use boxxy’s own token names.                                   | Consumers familiar with OpenTelemetry would have to learn another set of names.                            |
