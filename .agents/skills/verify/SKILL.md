---
name: verify
description:
  'Uses boxxy the way its owner and its agent sessions would with `bun verify`, and records the
  verdict that says what you checked. Load it before you check a change in the running app, drive a
  feature, or put the verdicts in a PR.'
metadata:
  wringer-template: 'sha256:e167803bf7f2'
  wringer-command: bun verify
---

# Verify boxxy

Use `bun verify` to start the app, drive what your change touches the way a user would, and record a
verdict of what you checked. Publish the report to the PR, and hand back its link and each feature
you could not check.

## Key rules

- [Check a change](#check-a-change): drive what your change touches, `done`, then publish.
- [What counts as proof](#what-counts-as-proof): the user's path, with trigger and end state.
- [Drive this app](#drive-this-app): this repo's targets, conventions and baseline.

## References

- [Features](references/features.md): to find the feature your change touches, by area.
- [Edit the skill](references/edit-the-skill.md): before you write or fix a map, or edit this skill
  or the registry.
- [When it goes wrong](references/when-it-goes-wrong.md): when a command fails, a feature misbehaves
  or `done` warns, and what to write in a verdict.
- [Exit codes](references/exit-codes.md): what to do for a failed command's `error.code`.
- [The envelope](references/envelope.md): to read a command's output, or print it in one line.

## Check a change

A feature file is a map, with no steps to run in order. Decide what your change needs checked, and
drive that. Run `bun verify --help` for the commands, and `bun verify <command> --help` for a
command's flags, before you guess one. When anything goes wrong, read
[When it goes wrong](references/when-it-goes-wrong.md).

1. In [Features](references/features.md), find each feature your change touches or your task names,
   and read its map.
2. Start the target your task names, or the first launch target in
   [Drive this app](#drive-this-app). `up` starts a launch target's app from your worktree. `attach`
   connects to an app that runs elsewhere, which never holds your edits. Run `bun verify doctor`.
   Expect: `data.passed: true`.
3. Take one feature at a time. Run `bun verify use --feature <feature>`, then drive each path your
   change can affect with the map's "How to drive it", and open each file in `evidence`.
4. Before the next feature, run
   `bun verify done --checked '<what you did, and what you then saw, in 1,000 characters or fewer>'`.
   Expect: `ok: true`, and no `warnings`.
5. Run `bun verify report --human`. Expect: a tick for each feature. Stop the run with `down`, or
   with `detach` for an attached app, so the run's processes free their memory before the push's git
   hook. Push, open the PR, and run `bun verify publish`. Expect: `ok: true`. Publish again after
   each later commit.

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

These hold for every feature, so keep them here and out of each map. The help marks each command
`[read]` or `[write]`, and a read-only target refuses each `[write]` command but `publish`.

<!-- repo: conventions -->

- Check a change on `local`: run `bun verify use --target local`, then `bun verify up`. The first
  `up` starts boxxy's server from your worktree on localhost, on an empty store, with the example
  deployment in `examples/deployment` live. While that server runs, a later `up` reuses it and its
  store. The example's invented writing steps run on the `fn` worker and the process worker, so no
  check needs a model key or the network. That server accepts drafts.
- Act as the owner with `bun verify boxxy run -- <words>`, which runs the real `boxxy` CLI with the
  owner's token. Put `--` before the CLI's words, and each `bun verify` flag before the `--`. Add
  `--example` to run the CLI in the example's folder, as `draft put` needs.
- The local server also serves its public door's `/mcp` on a loopback port of its own, with two
  service clients: `verify-agent`, with the read and write scopes, and `verify-reader`, with the
  read scope only. Act as an agent's MCP client with `bun verify boxxy mcp tools` and
  `bun verify boxxy mcp call <tool>`, which sign in as `verify-agent`, or with `--client reader` as
  `verify-reader`.
- boxxy moves an item on its own, within a second or two of a change. To read where an item settled,
  run `bun verify boxxy wait <item>`, never a sleep.
- Items stay for the whole run. File each item under a key no earlier check used, or run
  `bun verify up --restart` for an empty store.

<!-- /repo -->

**Reply:** the PR link that `bun verify publish` returned in `data.pr.url`, and each feature you
could not check, with the command that failed and its `error.code`, or what its map says and what
you saw.
