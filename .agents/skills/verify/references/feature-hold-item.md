# hold-item

An essay whose outline is refused holds for its owner, with the refusal as the hold's reason. The
owner closes the held essay, and it ends with the reason the owner gave.

## Sub-features

- hold: an essay of more than 2000 words gets a `refused` outline, and its flow holds with the
  reason `outline refused: …`. It wants no run.
- faults: an item held with `flow fault` shows each fault in `why` as its kind and message, and the
  `--human` form adds one `Fault · <kind> · <message>` line per fault. A newline in a thrown message
  prints there as `\u000a`, so the fault stays on its line. A hold of the flow's own, such as the
  outline's, shows `faults: []`. The example's flows never fault. To drive one, add a branch to a
  flow in `examples/deployment` that throws or loops forever on one field value, `draft put` the
  example, run `try` with `--type` and that value in `--fields`, then undo the branch, and read the
  hold with `wait`. A throw holds at once. A loop times out each evaluation at the local server's
  raised limit of 2000 ms, and the item holds at the third timeout in a row, within about ten
  seconds.
- not-now: a run waits when its worker answers `not-now`, and the item doesn't hold however often
  the worker answers it. `why --human` shows `last returned not-now` beside the run with the
  worker's reason, and `why` gives the reason as `returnedDetail`. Until the pool's pause ends, each
  run that waits in the pool, another item's included, shows `pool paused until` in `why --human`
  and `pausedUntil` in `why`. The pool pauses for one minute after the first `not-now` and two after
  the second, and the record gains one `attempt.returned` fact for each. The example's workers never
  answer `not-now`. To drive it, wrap the `proc` host in
  [start-example-server.ts](../../../../scripts/verify/harness/start-example-server.ts) so its first
  starts refuse with the cause `not-now`, drop the quick draft from the essay's flow, and run
  `up --restart`. Undo both edits after the check.
- close: `item close` ends the held essay, and the record gains its `item.ended` fact with the
  owner's reason.
- forget: dispatch keeps the held essay's settled outline attempt until the owner closes the essay,
  or until a retry of the outline starts, then forgets it. It keeps the newer attempt until the
  essay ends. Read each attempt's `forgotten_at` before and after you close or retry, with the
  `sqlite3` command in [carry-item](feature-carry-item.md).
- retry: the flow's hold names `outline/1`, so `why --human` lists it as `held · boxxy run retry`.
  Retry it with `run retry`. Retried unchanged, the essay is refused and holds again. After
  `item edit` sets `words` to 2000 or fewer, a retry outlines it, and the essay ends `published`.

## How a user reaches it

- The owner files an essay with a `words` count over 2000, as in
  [carry-item](feature-carry-item.md), and reads why it holds with `boxxy why`.
- Add `--human` to `boxxy why <item>` to read the hold reason beside the flow name.
- The owner closes it with `boxxy item close`.

## How to drive it

```wringer
bun verify boxxy run -- item file --type essay --key essay-rivers --title 'Every river' --fields '{"topic":"Every river","words":9000}'
bun verify boxxy wait essay-rivers
bun verify boxxy run -- item close --item essay-rivers --reason 'too long to outline'
bun verify boxxy record --item essay-rivers
```

- `wait` shows the hold and its reason.
- `item close` ends the essay as the owner.
- `record` shows the essay's facts, which end with `item.ended` and the owner's reason. The sender
  writes the record a second or so after the close, so read it again when the fact is missing.

## Gotchas

- Each check files a new item, so replace `essay-rivers` with a key no earlier check in the run
  used.
- `boxxy why` shows the stored evaluation, which keeps the hold after the close. Read the end in the
  record, or in `item list`, where the essay is no longer live.
- boxxy writes no `item.held` fact, so a hold adds no line to the record or the reports. Read the
  hold with `wait`.
