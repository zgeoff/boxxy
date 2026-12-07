# report-cost

The owner reads what an item cost and how long it took with `boxxy cost <item>` and
`boxxy times <item>`. boxxy sends each item's facts to pepys, the service that stores them, and the
two reports come back from pepys through the server.

## Sub-features

- cost: `cost` shows one line for each phase, product and model, with its requests, tokens and cost
  in USD, and the totals. A rework round's cost shows apart, under `reworkCostUSD`.
- times: `times` shows the minutes of each step from triage to deploy, with the time each ended. A
  step that has not happened shows `null`.
- behind: both reports show under `behind` how many facts pepys has yet to take.
- outbox: `boxxy status` shows the outbox that carries the facts, and `boxxy outbox retry` clears
  the park mark of each parked row and answers how many.

## How a user reaches it

- The owner runs `boxxy cost`, `boxxy times` and `boxxy outbox retry`.
- An MCP client calls `report_cost` and `report_stage_times`.

## How to drive it

```wringer
bun verify action land-item --title "Show the theme in the header"
bun verify boxxy run cost @current
bun verify boxxy run times @current
bun verify boxxy run outbox retry
```

- `action land-item` takes an item to a merge, sends pepys one model request of the build and one of
  the review, and drains the outbox. The reports then hold both requests, and the minutes that each
  session of the action worked.
- Read a report for an item with no attempt too: file one with `action file-item` and run
  `bun verify boxxy run cost @current`.

## Gotchas

- pepys runs inside the harness, so a pepys that does not answer is out of reach here.
- The harness drains the outbox itself, and `boxxy status` shows its sink as `none`. A parked row
  never appears, so `outbox retry` answers `unparked: 0`.
- The costs and minutes come from `land-item`. Write none of them into this file.
