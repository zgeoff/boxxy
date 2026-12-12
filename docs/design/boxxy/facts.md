# The facts

- **Decision records:** [0013](../../decisions/0013-one-write-path-per-fact.md)

Each fact in [the record](./record.md) says one thing that happened to an item, a run, an attempt
or a deployment version. Its reader is an agent that has only the record, so each fact is complete
and raw, its published schema says what every field means, and every fact joins to the others on an
id: the item's key, the run's key or the attempt's `attemptId`.

## Shape

```mermaid
flowchart LR
  item[item.filed] --> wanted[run.wanted]
  wanted --> claimed[attempt.claimed]
  claimed --> started[attempt.started]
  started --> settled[attempt.settled]
  settled -->|"next evaluation"| wanted
  settled --> ended[item.ended]
```

## Contracts

### The fact types and what a fact names

The model lib, `@boxxy/model`, holds every fact type and each part a fact names, as zod schemas that describe each field. See [the facts](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/facts.md) for them.

### What one settled attempt gives a consumer

A consumer that joins the facts of one attempt on `attemptId` can answer these questions.

| Question     | Answer                                                                 | From                                             |
| ------------ | ---------------------------------------------------------------------- | ------------------------------------------------ |
| What ran     | item, item type, flow, step, key, recipe, worker, attempt number       | `AttemptRef`, `RanWith`                          |
| When         | wanted, claimed, started, ended                                        | `at` of `run.wanted` and the three attempt facts |
| How long     | queue time (wanted to claimed), start time, run time                   | differences of those                             |
| What it hit  | the pull requests, repos and other outside things it touched           | `touched`                                        |
| With what    | deployment version, recipe hash, input versions, the worker's bag      | `version`, `RanWith`, `attempt.started`          |
| At what cost | tokens by model, and the host's price with its basis                   | `usage`                                          |
| How it ended | the outcome, or failed, timed out, cancelled or returned               | `attempt.settled`, `attempt.returned`            |
| Why it ran   | the fact that caused the evaluation, and the keys it read              | `trigger` and `reads` of `run.wanted`            |
| Why then     | the pool, the run's sort key and the seats at the pick                 | `decision.recorded`, `attempt.claimed`           |
| Is it real   | whether the item is a try                                              | `try`                                            |

## Constraints

- One function writes each fact type. No second code path emits it.
- Every `attempt.claimed` is followed by one `attempt.returned` or one `attempt.settled` with the
  same `attemptId`, and never both.
- A fact holds every step input, outcome value, report value and message value whole, so an agent
  reading the record alone can explain a run. It holds no prompt text, skill or transcript: those go
  by version, commit or hash.
- A person's wait shows as the time from a `report.sent` to the `message.received` that answers
  it. The flow's code links the two, so a consumer reads the link from the report's value.
- `inputTokens` includes cached tokens. A worker whose host reports input tokens without them adds
  the two cache counts before it reports.
- `usage` counts one attempt's model calls alone, in a continued session too. A worker that cannot
  read them, or cannot separate them, reports `unavailable`, never an empty list and never zeros.
- A host that gives totals with no split by model gets one `ModelUsage` entry, under the model the
  worker asked for.
- `cost.basis` is `list-price` when the host prices tokens from a catalog, such as for a
  subscription, and `charged` only when the host reports what the provider billed. A price of 0
  that the host gives for an unknown price is `null`.
- Every fact about a try item, and about a run or an attempt of one, has `try: true`.
- `trigger` names a fact with a lower `sequence`: one about the same item, the `item.ended` of an
  item it filed, a `version.loaded`, or the parent's fact for an item a flow filed.
- A fact the engine writes takes its `trigger` and `reads` from the item's stored evaluation, which
  [the engine](./engine.md) defines.

## Designer's calls and assumptions

- **One fact per moment of an attempt.** A consumer sees a claim when it happens, and an attempt
  that never settles still leaves its start. The option turned down is one summary fact at the end.
- **The token names are OpenTelemetry's,** and boxxy takes nothing else from that standard, which
  has no convention for work that queues for hours or waits on a person.
- **`run.wanted` carries the trigger and the reads.** One link cannot name a run that waits on two
  results, or one that a version load caused. Both are known when the run first appears.
- **Assumes each agent worker can report tokens by model for one attempt.** The agent host
  exports a usage event per model request. Before building usage capture, the builder confirms
  the worker can read those events for one session, summed by model, and can leave out the
  requests of an earlier attempt in a continued session. When it cannot do either, the worker
  reports `unavailable` for those attempts and the builder says so in the pull request.
- **Assumes the worker host can report the commit a workspace started at.** The host pins a commit
  when it clones a workspace. The builder checks that the host returns it. When it does not, the
  worker resolves the commit before it starts the attempt. Each worker plug-in names its bag's keys,
  as [`worker-agent-sdk`](https://github.com/zgeoff/boxxy/blob/5eaa4e0a/docs/architecture/worker-agent-sdk.md#the-query) does.

## Builder decides

- The names of internal functions and files.
- The wording of each field's description in the published schema.

## Out of scope

- The envelope, the order of the stream and delivery to sinks: [the record](./record.md).
- Summaries and views, such as cost to land an item, time per step, or a board of live items. A
  consumer builds them from the facts.
