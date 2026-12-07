# 0007: The worker reports spend, under OpenTelemetry's token names

Date: 2026-11-04
Updated: 2026-12-08

## Decision

boxxy takes each attempt's token spend from the worker that runs it, and emits it in the record.
The [dispatch design](../design/boxxy/dispatch.md) defines a worker's reading, and the
[record design](../design/boxxy/record.md) defines the usage a fact carries.

- A worker's reading carries the attempt's token totals by model: input, output, cache read and
  cache write.
- The record names the totals with OpenTelemetry's model usage names, such as
  `gen_ai.usage.input_tokens`. boxxy takes the names from that standard and nothing else.
- Input tokens include cached tokens, as the standard counts them. A worker whose host reports
  input without the cache adds the two cache counts.
- boxxy stores no telemetry. A consumer of the record stores spend and answers each cost query.
- Prompt and response text stay out of the record.

## Rejected alternatives

| Option                                                               | Why not                                                                                                              |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| the agents' OTel logs, joined to an attempt by the agent session id | the earlier decision: the record of an attempt had no cost until a consumer joined a second stream to it             |
| the past-log read only                                               | it answers nothing going forward, and it is not boxxy's capture path                                                 |
| token usage from hooks                                               | no hook payload carries token usage                                                                                  |
| transcripts as the main source                                       | boxxy captures structured data first; transcripts are a fallback                                                     |
| token names of boxxy's own                                           | OpenTelemetry's names are the ones a consumer most likely already knows                                              |

## Why

Where token spend goes is the first question boxxy must answer, and the record of an attempt must
answer it alone: what ran, with what versions, at what token cost. The worker already reads its
session's state from the host, so the totals arrive with each reading. A one-off read of past
session logs gave a baseline for the weeks before boxxy existed (measured).

## Changes

- 2026-12-08: spend comes from the worker's readings and goes out in the record. boxxy joined the
  agents' OTel logs to attempts by session id before, and counted input tokens without the cache.
