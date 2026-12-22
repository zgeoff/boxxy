# watch-awaiting

The owner watches the live items that wait on a message. On connect, the watch prints a line for
each item that waits, with the report the item sent before the wait. It then prints a line each time
a live item starts or stops waiting. With `--ended`, it prints a line for each item that ends, and
`item get --result` reads what an ended item ended with. The example's `memo` item type sends an
`approvalNeeded` report, then waits on an `approve` message.

## Sub-features

- connect: a watch opened while a memo waits prints `waiting` for the memo and `approve`, with the
  `approval/1` report.
- start: a memo filed while a watch runs shows up as `waiting` at the end of the next dispatch pass.
- stop: a sent `approve` message, or a close of the memo, prints `stopped` for the memo.
- why: `boxxy why` on a waiting memo lists `approve`, the JSON Schema of its value, and the memo's
  `approvalNeeded` report under `approval/1`. With `--human`, it prints the message with the
  report's value.
- refused send: `item send` with a value the schema refuses, such as a string, gets a refusal that
  ends with the schema.
- end: Ctrl-C ends the watch with success, and leaving out both `--awaiting` and `--ended` is a
  usage error.
- ended: `item watch --ended` prints one line, `{kind: 'ended', item, type, reason, sequence}`, for
  each item that ends. `--since N` first prints each ending after sequence N, in order. A try item
  never shows.
- result: `item get <key> --result` adds `result` with the end `reason` and `value` for an ended
  item, and `null` for a live one. Without `--result`, the output has no `result` key.
- human: `--human` prints one readable line per event. Can't be driven: `boxxy watch` runs the watch
  in JSON only.
- refused: a caller the middleware refuses gets `call_refused`. Can't be driven: the local server
  makes every CLI call as the owner.

## How a user reaches it

- The owner runs `boxxy item watch --awaiting`, and adds `--human` for one readable line per event.
- The owner runs `boxxy item watch --ended --since N` to hear about each item that ends after
  sequence N, and reads what it ended with by running `boxxy item get <item> --result`.
- The owner reads what a memo awaits with `boxxy why <item>`.
- The owner files a memo with `boxxy item file`, answers it with `boxxy item send`, or ends it with
  `boxxy item close`.

## How to drive it

```wringer
bun verify boxxy run -- item file --type memo --key memo-tides --title 'Tides' --fields '{"text":"Print the tide tables?"}'
bun verify boxxy watch --for-ms 2000
bun verify boxxy run -- why memo-tides
bun verify boxxy run -- why memo-tides --human
bun verify boxxy run -- item send --item memo-tides --message approve --value '"yes"'
bun verify boxxy run -- item send --item memo-tides --message approve --value '{"approved":true}'
bun verify boxxy run -- item watch
bun verify boxxy watch --ended --since 0 --for-ms 2000
bun verify boxxy run -- item get memo-tides --result
```

- `boxxy watch` runs the real CLI's watch, presses Ctrl-C `--for-ms` after the CLI can catch it, and
  shows each event the CLI printed with its exit code. Add `--until-events N` to press Ctrl-C as
  soon as the CLI has printed N events, or at `--for-ms` when fewer arrive. Events that arrive
  together can take the result past N. On a host without `/proc`, such as macOS, the time counts
  from the CLI's start, so a slow start can end the watch with 130 and no events.
- To see a change arrive live, run `bun verify boxxy watch --for-ms 8000` in the background, and
  file, send or close a memo while it runs.
- `boxxy watch --ended` runs `item watch --ended`, and `--since N` passes `--since N`. Take N from
  the `sequence` of a line an earlier run printed, and expect only later endings. The `approve` send
  ends `memo-tides`, so `--since 0` prints its line.
- `item watch` without `--awaiting` or `--ended` shows the usage error, so `bun verify` reports the
  command as `check-failed`, with the CLI's message.

## Gotchas

- `boxxy wait` waits until the item's verdict leaves `waiting`, and a memo stays `waiting` until its
  answer arrives, so `wait` on an unanswered memo runs to its deadline. Read the memo's wait with
  `bun verify boxxy run -- why memo-tides`.
- A watch connected after the dispatch pass that read the memo's answer prints nothing for that
  memo. One connected between the answer and that pass prints `waiting`, then `stopped`.
- Each check files a new memo, so replace `memo-tides` with a key no earlier check in the run used.
