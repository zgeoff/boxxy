# record

boxxy writes every fact it records to the record file through the JSONL sink, and each report and
bound fact of the example's flows to the reports file through the JSONL reporter. An agent reads the
record from those files, one JSON line per fact or report.

## Sub-features

- record: each item, attempt, cancel, report and end, in sequence order, from `item.filed` to
  `item.ended`.
- reports: the essay's `published` report, and the `item.ended` fact of each essay and proofread
  item, which the example's flows bind to the `jsonl-file` reporter.

## How a user reaches it

- An agent reads the files that the server install names for the sink and the reporter. On `local`
  they sit in the run's folder, and `bun verify boxxy record` and `bun verify boxxy reports` read
  them.

## How to drive it

Carry an essay to its end as [carry-item](feature-carry-item.md) says, then read what boxxy wrote
about it. The commands below name `essay-tides`. Give them the key you carried instead.

```wringer
bun verify boxxy record --item essay-tides
bun verify boxxy reports --item essay-tides
bun verify boxxy reports --item essay-tides/proofread
```

- `record` shows the essay's facts in sequence order.
- `reports` shows the essay's `published` report and its `item.ended` fact, each one line.

## Gotchas

- The sender writes both files a second or so after a change, so read again when the last fact is
  missing.
- Each fact names the version it ran on, so every line of one run names the same version.
