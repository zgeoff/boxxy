# carry-item

The owner files an essay, and boxxy carries it to its end on its own: the essay's flow outlines it,
races a quick draft against a careful one, files a proofread item for the draft that landed first,
and ends as `published` once that item ends.

## Sub-features

- file: `item file` files an essay of the example deployment, and answers with its key. The essay's
  text goes in `--body`: `item file` and `item edit` refuse fields with a `body` key with
  `fields_refused`, whose message names the top-level body field, and store nothing. They refuse a
  top-level field that the essay's schema would drop, such as `title` or `owner`, with
  `fields_refused` too, one issue per field, and store nothing.
- item types: `item types` lists each item type of the live version, such as `essay` and `memo`,
  with the flow it runs and the JSON Schema of its fields. `item file` of an item type the live
  version lacks answers `item_type_unknown`, whose next command is `boxxy item types`, and stores
  nothing.
- outline: the `outline` step runs on the `fn` worker, and its outline holds three sections.
- draft race: `draft/quick` runs on the `fn` worker and `draft/careful` on the process worker, as a
  command of its own. The flow takes the draft that landed first, and cancels the other when it is
  still going.
- child item: the essay files a `proofread` item under the key `<essay key>/proofread`, and waits
  for it to end. The proofread item ends `clean`, or `marked` when the text holds `TODO`.
- end: the essay ends `published`, with the draft's text and the proofread's outcome.
- saved version: the server stores the live version in the run's `versions` table, so a restart on
  the same store loads it again. Read it with
  `bun verify exec -- sqlite3 .wringer/runs/<run>/boxxy.db 'SELECT hash, length(bundle), live FROM versions'`,
  and check that the one live row holds the hash that `wait` shows as the essay's `version`.
- forget: once the essay and its proofread item end, dispatch forgets each of their attempts, and
  the process worker frees the careful draft's worktree. Read each attempt's `forgotten_at` and
  `forget_failure` with
  `bun verify exec -- sqlite3 .wringer/runs/<run>/boxxy.db 'SELECT attempt_id, forgotten_at, forget_failure FROM attempts'`,
  where `<run>` is the newest folder in `.wringer/runs`. Then list
  `.wringer/runs/<run>/processes/worktrees`, and check that the careful draft's folder is gone.
- resumed session: when a worker that can continue a session takes a run back with `not-now` part
  way through, dispatch asks for the same session in the run's next attempt on that worker and
  function. It forgets the returned attempt only once the item ends. Can't be driven: the example's
  steps run on the `fn` worker and the process worker, which continue no session.

## How a user reaches it

- The owner runs `boxxy item types` to find the item types and the fields each one takes.
- The owner runs `boxxy item file` with the type `essay`, a key, a title, and fields with a `topic`
  and a `words` count up to 2000. An essay of more words holds, as [hold-item](feature-hold-item.md)
  says.

## How to drive it

```wringer
bun verify boxxy run -- item types
bun verify boxxy run -- item file --type nope --key nope-unknown --title Unknown --fields '{"topic":"Tides"}'
bun verify boxxy run -- item get nope-unknown
bun verify boxxy run -- item file --type essay --key essay-tides --title Tides --fields '{"topic":"Tides","words":800}'
bun verify boxxy wait essay-tides
bun verify boxxy run -- history pull essay-tides
bun verify boxxy wait essay-tides/proofread
bun verify boxxy run -- item list
bun verify boxxy run -- item file --type essay --key essay-misfiled --title Misfiled --fields '{"topic":"Tides","words":800,"body":"The text."}'
bun verify boxxy run -- item file --type essay --key essay-extra --title Extra --fields '{"topic":"Tides","words":800,"title":"Extra"}'
bun verify boxxy run -- item get essay-extra
bun verify boxxy run -- item file --type essay --key essay-oceans --title Oceans --body 'Every ocean.' --fields '{"topic":"Oceans","words":9000}'
bun verify boxxy run -- item edit --item essay-oceans --fields '{"topic":"Oceans","words":9000,"body":"The text."}'
bun verify boxxy run -- item edit --item essay-oceans --fields '{"topic":"Oceans","words":9000,"owner":"ops"}'
bun verify boxxy run -- item get essay-oceans
```

- `item types` shows `essay` with its flow and the schema of `topic` and `words`.
- `item file` of `nope-unknown` names an item type the example lacks, and answers
  `item_type_unknown`. `item get` answers `item_not_found`.
- `item file` files the essay. Use a key no earlier check used.
- `wait` shows the essay's verdict once its flow settles, with the keys it read.
- `history pull` shows each attempt in order, so you see which draft landed first, and the cancel of
  the other when it was still going.
- `wait` on the child's key shows the proofread item's own end.
- `item list` shows the essay and its proofread item, each no longer live once it ends.
- `item file` of `essay-misfiled` puts a `body` key in the fields, and answers `fields_refused`.
- `item file` of `essay-extra` puts a `title` key in the fields, and answers `fields_refused`, whose
  message says to pass `title` beside the fields. `item get` answers `item_not_found`.
- `essay-oceans` holds, as [hold-item](feature-hold-item.md) says, so it stays live for the edit: an
  ended item answers `item_ended` first. Its `item edit` puts a `body` key in the fields and answers
  `fields_refused`. Its `item edit` with an `owner` key answers `fields_refused` that names the
  field, and `item get` shows the body and fields as filed.

## Gotchas

- Either draft can land first, so the winner differs from run to run. Both drafts give the same
  text.
- The cancelled draft can still settle after its cancel, and its attempt shows in the history.
- When both drafts settle before the flow next runs, the history shows no cancel.
