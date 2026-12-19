# try-copy

The owner puts the example deployment as a draft, and tries it on a copy of an essay that already
ran: the copy holds the essay's history up to one of its steps, and the draft's flow runs the essay
again from that step. `try get` then shows each run beside the essay's own run under the same key.

## Sub-features

- draft: `draft put`, run in the example's folder, puts the example's files as a draft, and answers
  with its id.
- copy: `try` with `--from` and `--at` files a try item whose history holds the essay's entries up
  to the first claim under `--at`, and nothing after it.
- fresh: `try` with `--type`, `--title` and `--fields` files a try item that runs the draft's flow
  from its first step, with no copied history.
- forms: `try` with flags from both forms, or with one form short of a flag, exits with a usage
  error whose issue names each form's parameters, and files nothing.
- comparison: `try get` prints a `filed` line, then a `settled` line for each run the try settled,
  then a `state` line. A `compared` line follows each `settled` line whose key the essay settled
  too, with the essay's own run under that key.
- refusal: a copy at a key the essay never ran, or that the draft's flow doesn't ask for, is refused
  with `try_key_not_wanted`, and files nothing.
- continued session: a copy at a key whose run continues another run's session is refused with
  `try_key_continues`. You can't drive it, because the example's steps run on the `fn` worker and
  the process worker, which continue no session.

## How a user reaches it

- The owner runs `boxxy draft put` in the deployment's repo, then
  `boxxy try --draft <draft> --from <essay> --at <key>`, then `boxxy try get <try>`.
- An agent session calls the `boxxy_try_file` MCP tool with the same parameters. Drive it with
  `bun verify boxxy mcp call boxxy_try_file`, as [mcp-tools](feature-mcp-tools.md) says. A draft
  belongs to the caller that put it, so the agent client puts its own draft with `boxxy_draft_put`,
  with the example's files as `files`. A try on the owner's draft gets `draft_not_found`.

## How to drive it

```wringer
bun verify boxxy run -- item file --type essay --key essay-moon --title Moon --fields '{"topic":"The moon","words":600}'
bun verify boxxy wait essay-moon
bun verify boxxy run --example -- draft put
```

- File and wait for a past essay first, under a key no earlier check used.
- `--example` runs the CLI in the example's folder, so `draft put` sends the example's files.
- Then run `bun verify boxxy run -- try --draft <draft> --from essay-moon --at draft/careful` with
  the draft's id, `bun verify boxxy wait try/<try>` with the try's id, and
  `bun verify boxxy run -- try get <try>`.
- `bun verify boxxy run -- history pull try/<try>` shows the copied `outline/1` entry before the
  try's own runs.
- For a fresh try, run
  `bun verify boxxy run -- try --draft <draft> --type essay --title <title> --fields <fields>` in
  place of `--from` and `--at`.
- For the forms, add `--from essay-moon --at draft/careful` to a fresh try, or drop `--at` from a
  copy, and run `item list` to see no new try item.
- For the refusal, copy at a key the essay never ran, such as `review/1`, and run `item list` to see
  no new try item.

## Gotchas

- Add `--human` to `try get` to compare durations in seconds. In JSON lines, read fractional
  minutes.
- The draft holds the same files as the live version, but `draft/quick` and `draft/careful` race, in
  the try and in the essay. Either one can land first in each, so a `compared` line under either key
  can show `cancelled` on one side and an outcome on the other.
- A draft expires 24 hours after its put, and the server forgets it on a restart.
