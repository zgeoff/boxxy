---
name: verify
description:
  'Uses boxxy the way its owner and its agent sessions would with `bun verify`, and records the
  verdict that says what you checked. Load it before you check a change in the running app, drive a
  feature, or put the verdicts in a PR.'
metadata:
  wringer-template: 'sha256:51d01a922b41'
  wringer-command: bun verify
---

# Verify boxxy

Use `bun verify` to start the app, drive what your change touches the way a user would, and record a
verdict of what you checked. Publish the report to the PR, and hand back its link and each feature
you could not check.

## Key rules

- [Check a change](#check-a-change): drive what your change touches, `done`, then publish.
- [What counts as proof](#what-counts-as-proof): the user's path, with trigger and end state.
- [Drive this app](#drive-this-app): this repo's conventions and baseline.
- [Write a map](#write-a-map): four sections, and one line for each sub-feature.
- [Keep the map true](#keep-the-map-true): fix a wrong map in the same PR, assert no exact output,
  and follow the item you created.
- [Targets](#targets): a launch target, unless your task names another.
- [Commands](#commands): `--help` before you guess a flag.

## References

- [Features](references/features.md): to find the feature your change touches, by area.
- [When it goes wrong](references/when-it-goes-wrong.md): when a command fails, a feature misbehaves
  or `done` warns, and what to write in a verdict.
- [Exit codes](references/exit-codes.md): what to do for a failed command's `error.code`.
- [The envelope](references/envelope.md): to read a command's output, or print it in one line.
- [Edit the skill](references/edit-the-skill.md): before you edit this skill, a map or the registry.

## Check a change

A feature file is a map, with no steps to run in order. Decide what your change needs checked, and
drive that. When anything goes wrong, read [When it goes wrong](references/when-it-goes-wrong.md).

1. In [Features](references/features.md), find each feature your change touches or your task names,
   and read its map.
2. Start the target your task names, or the first launch target in [Targets](#targets). Run
   `bun verify doctor`. Expect: `data.passed: true`.
3. Take one feature at a time. Run `bun verify use --feature <feature>`, then drive each path your
   change can affect with the map's "How to drive it", and open each file in `evidence`.
4. Before the next feature, run `bun verify done --checked '<what you did, and what you then saw>'`.
   Expect: `ok: true`, and no `warnings`.
5. Run `bun verify report --human`. Expect: a tick for each feature. Stop the run with `down` or
   `detach`, so the app frees its memory before the push's git hook. Push, open the PR, and run
   `bun verify publish`. Expect: `ok: true`. Publish again after each later commit.

## What counts as proof

Keep these rules in every check. A verdict is your claim that you kept them.

- Drive the path a user takes. Use a query command only to read the state of what you drove, before
  and after it.
- Run `use --feature` before you drive a feature, so its commands count towards its verdict.
- Run `doctor` before you drive: a check of a stale app proves nothing.
- Cover each way in, and the success, cancel, error, empty and reload paths the change can affect.
- Check an effect beyond the page, such as a stored row, a log line or a response.
- Show the trigger and the end state together, in `--checked` and its evidence.
- Count a stub or a fake only where the real outside system would stand, never in place of the app's
  own code, storage or path under test.
- When a path can't be reached, name it in `done` with what blocks it, and drive the closest path
  that can.

## Drive this app

These hold for every feature, so keep them here and out of each map.

<!-- repo: conventions -->

- The first `bun verify up` of a run starts boxxy on an empty store, with a fake clock, worker,
  GitHub and notifier. A later `up` reuses the running app and its store. The local server knows one
  repo, `example/app`, and refuses an item for any other.
- Each time boxxy shows comes from the fake clock, which starts in 1970. Only a command moves it, so
  never wait for it. Pass `--minutes` to `action run-session`, which refuses to run without it, and
  to `action tick` whenever a step waits on time: a tick without it moves no time, so a merge after
  a sign-off never runs.
- State from earlier checks stays for the whole run: items, notices, a registered session and the
  rules an action loaded. Find yours by the current item's ID, which `bun verify boxxy current`
  gives, or run `bun verify up --restart` for a clean store.
- The `file-item`, `land-item` and `hold-at-signoff` actions file a new item and close the item that
  was current. Close each other item you leave open with `boxxy run -- item close`, or a later tick
  claims it.
- The fakes never fail on their own, so a failure of GitHub, the worker or the notifier is out of
  reach unless a command sets it. Name such a path in `--not-reached`.
- `boxxy run` fails with `check-failed` when the CLI exits non-zero, and its message holds what the
  CLI printed. Read the refusal there.

<!-- /repo -->

## Write a map

Write each map in this shape, and keep it about this short:

```markdown
# <feature>

<What the feature does for a user, in a sentence or two.>

## Sub-features

- <name>: <what exists, as a user sees it>
- <name>: <what exists>. Can't be driven: <what blocks it>.

## How a user reaches it

- <each way in, such as a page and the button to press>

## How to drive it

<The commands that drive it, in a `wringer` block, and what each one is for.>

## Gotchas

- <what misleads an agent that drives this feature>
```

## Keep the map true

- When a map disagrees with the app, or your change adds or changes behaviour, fix the map in the
  same pull request.
- Keep a map at the level of behaviour, and short enough to drive without reading the source. Split
  a file when one of its sections needs its own preconditions.
- When a feature needs another feature's setup, such as connecting an account, link that feature's
  map instead of copying its steps.
- Name what exists and what a user sees. Never assert an exact output, such as an exit code, a
  payload or a message's full text. Never use a command flag that fails on a mismatch, such as
  `--count`. Nothing checks a value in a map, so a map that asserts one is a test nobody runs. Put
  that check in the repo's tests.
- To show a write happened, find the item your check created, and show its state before and after
  the trigger. Never compare a count with a baseline, because another check's write changes the
  count too.
- Mark each path the repo's commands can't drive with what blocks it, so the next agent names that
  path in `--not-reached` and drives the closest one.

## Targets

`up` starts a launch target's app from your worktree, and `down` stops it. `attach` connects to an
app that runs elsewhere and never holds your edits, and `detach` leaves it running. `use --target`
picks the target for later commands.

<!-- repo: targets -->

| Target  | Start with                                                 | Access     | Notes                                                                           |
| ------- | ---------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------- |
| `local` | `bun verify use --target local`, then `bun verify up`      | read-write | Starts boxxy on an empty store, with a fake clock, worker, GitHub and notifier. |
| `prod`  | the steps in [Check the deployed door](references/prod.md) | read-only  | The deployed public door. Only the `mcp` and `http` commands reach it.          |

<!-- /repo -->

## Commands

Run `bun verify --help` for the commands, each marked `[read]` or `[write]`, and
`bun verify <command> --help` for a command's flags. A read-only target refuses each `[write]`
command but `publish`.

<!-- repo: commands -->

- `bun verify boxxy run <words>` runs the real `boxxy` CLI, as the owner or a session:
  `bun verify boxxy run item show @current`. `@current` stands for the current item. Put `--` before
  words that start with `-`, and each `bun verify` flag before the `--`:
  `bun verify boxxy run --get items -- item list --held`. `--stdin '<text>'` feeds stdin.
  `bun verify boxxy run -- <command> --help` prints a command's help.
- `bun verify action tick` runs one tick. `--minutes` moves the clock first.
- `bun verify action file-item` files the item you drive, as the conventions above say. An item
  filed through `boxxy run` stays open, and a tick can claim it: file it `--held`, or close it.
- `bun verify action run-session` runs a whole attempt. To act as the session, run the
  `start-session` action, `attempt` and `hook` commands through `boxxy run`, then the `end-session`
  action with `--attempt <attempt>`.
- `action` and `boxxy` commands reach `local` only. Publish as
  [Publish the report](references/publish.md) says.

<!-- /repo -->

<!-- repo: registry -->

[The registry](../../../apps/cli/src/test-utils/verify/verify-registry.ts) declares the targets,
actions, commands, doctor checks and features. CI runs `bun run verify:lint` on each PR.
[Verify maps](../../../docs/architecture/repo/verify-maps.md) describes the harness behind `local`.

<!-- /repo -->

**Reply:** the PR link that `bun verify publish` returned in `data.pr.url`, and each feature you
could not check, with the command that failed and its `error.code`, or what its map says and what
you saw.
