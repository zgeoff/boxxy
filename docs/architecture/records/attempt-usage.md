# Attempt usage

Boxxy accounts for model spend by attempt, even when several attempts share an agent session.
The owner can read the worker's recorded usage without joining a separate telemetry stream.
Unknown usage stays distinct from a measured zero.
A try comparison carries the usage recorded for the attempts it compares.

```mermaid
flowchart LR
    session[Session totals] --> worker[Worker reading]
    worker --> attempt[Stored attempt]
    attempt --> settled["attempt.settled"]
    attempt --> returned["attempt.returned"]
    settled --> comparison[Try comparison]
```

An attempt is one execution of a run. An agent session holds the conversation a later attempt can
resume. A reading is the worker's report on an attempt. The record is the ordered stream of facts
boxxy writes about the work. A try runs an item against a draft deployment.

[Dispatch and continuation](../work/attempts.md) explains how a run gets its worker and session.
[Facts and delivery](./facts-and-delivery.md) explains how readers receive the record.
[Tries](../work/tries.md) explains how a try copies a past item or starts fresh.

## Worker readings

Report cumulative usage for the attempt so dispatch can replace a reading without adding the same
tokens twice. Count by provider and model. Input tokens include cache reads and writes under the
OpenTelemetry convention, so consumers can break out the cache without adding it to input again.
Keep `charged` USD for what the provider billed and `list-price` USD for a price based on token use.
A worker that measures tokens without a price reports `cost: null`.

Use `reported` with an empty model list for measured zero tokens and `unavailable` when the worker
cannot measure usage. The process worker takes optional usage from its exit outcome. The in-process
worker has no usage source. The Claude worker gets usage from the SDK's result message, so an error
result or a result without a valid outcome can still carry usage.

## Session totals

The Claude worker saves cumulative model counters and cost with the session. It captures those
totals when the attempt starts and subtracts them from the result when it reports usage.
A fresh session starts from zero. The worker omits models whose counters did not change and
reports the price difference as `list-price`.

If the result drops a prior model or lowers a saved token counter or the session cost, the worker
reports `unavailable` and keeps the session's saved totals. If the result passes this check while
the worker still tracks the attempt, save the new session totals before exposing the result, so
the next continuation can use them as its baseline. The model counters recorded in `attempt.started`
describe the baseline captured at the start.

## Settlement facts

When dispatch keeps an attempt running, it saves usage from the worker's running reading. When
selecting usage, dispatch keeps an existing snapshot if a reading has unavailable usage or a lower
sum of input and output tokens. A reported snapshot with an equal or higher sum replaces the whole
snapshot, so the rule protects the overall token count and lets the worker revise model detail or
price.

Dispatch writes the attempt's end and its fact in one transaction. Keep usage with the end even
when output validation fails or a committed cancellation changes the outcome. When dispatch stops
an attempt, it settles with the usage already selected before the stop call. When dispatch ends an
attempt after the worker reports it gone, it uses the stored snapshot. Without selected usage,
`attempt.settled` uses `unavailable` and `attempt.returned` keeps `null`. A return at an account
limit can still carry measured spend.

## Usage in try comparisons

`boxxy try get` takes usage from the latest `attempt.settled` in fact order under each settled run
key. When both items have a settlement for the same key, it pairs the copied try's usage with the
source item's latest settlement at read time. Both sides keep the usage as recorded, including
`unavailable` and the price basis. To account for spend across retries and returns, read the
earlier settlements and `attempt.returned` facts as well.
