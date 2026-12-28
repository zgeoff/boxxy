# Attempt usage

Boxxy accounts for model spend by attempt, even when several attempts share an agent session. As the
owner, you can read the worker's recorded usage without joining a separate telemetry stream. Unknown
usage stays distinct from a measured zero. When you compare tries, you see the recorded usage for
each attempt you compare.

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

Read [Dispatch and continuation](../work/attempts.md) to see how a run gets its worker and session.
Read [Facts and delivery](./facts-and-delivery.md) to see how readers receive the record. Read
[Tries](../work/tries.md) to see how a try copies a past item or starts fresh.

## Worker readings

Report cumulative usage for the attempt so dispatch can replace a reading without adding the same
tokens twice. Count by provider and model. Input tokens include cache reads and writes under the
OpenTelemetry convention, so consumers can break out the cache without adding it to input again. Use
`charged` USD for what the provider billed and `list-price` USD for a price based on token use. A
worker that measures tokens without a price reports `cost: null`.

Use `reported` with an empty model list for measured zero tokens and `unavailable` when the worker
cannot measure usage. The process worker takes optional usage from its exit outcome. The in-process
worker has no usage source. The Claude worker gets usage from the SDK's result message, so an error
result or a result without a valid outcome can still carry usage.

## Session totals

The Claude worker saves cumulative model counters and cost with the session. When it reports usage,
it subtracts the totals it captured at the start of the attempt from the totals in the result. A
fresh session starts from zero. The worker omits models whose counters did not change and reports
the price difference as `list-price`.

If the result drops a prior model or lowers a saved token counter or the session cost, the worker
reports `unavailable` and keeps the session's saved totals. If the result passes this check while
the worker still tracks the attempt, save the new session totals before making the result available
so the next continuation can use them as its baseline. Read the starting model counters in
`attempt.started`.

## Settlement facts

When dispatch keeps an attempt running, it saves usage from the worker's running reading. When
selecting usage, dispatch keeps an existing snapshot if a reading has unavailable usage or a lower
sum of input and output tokens. Replace the whole snapshot when the worker reports an equal or
higher sum. This keeps the token count from falling and lets the worker revise model detail or
price.

Dispatch writes the attempt's end and its fact in one transaction. Keep usage with the end even when
output validation fails or a committed cancellation changes the outcome. When dispatch stops an
attempt, it settles with the usage it selected before the stop call. If the worker reports that an
attempt is gone, dispatch uses the stored snapshot when it ends the attempt. If dispatch has
selected no usage, it writes `unavailable` in `attempt.settled` and leaves usage as `null` in
`attempt.returned`. Dispatch can still record measured spend when it returns an attempt whose worker
answers `not-now` after the attempt ran.

## Usage in try comparisons

`boxxy try get` reads usage for each settled run key from the last `attempt.settled` in fact order.
When both items have a settlement for the same key, the command reads the source item's latest
settlement and pairs its usage with the copied try's usage. You see the usage for both as recorded,
including `unavailable` and the price basis. To account for spend across retries and returns, read
the earlier settlements and `attempt.returned` facts as well.
