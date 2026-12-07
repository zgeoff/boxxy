---
name: verify
description:
  'Uses boxxy the way its owner and its agent sessions would with `bun verify`, and records the
  verdict that says what you checked. Load it before you check a change in the running app, drive a
  feature, or put the verdicts in a PR.'
metadata:
  wringer-template: 'sha256:4f475737891c'
  wringer-command: bun verify
---

# Verify boxxy

Use `bun verify` to start the app, drive what your change touches the way a user would, and record a
verdict that says what you checked. Put the report in the PR with `bun verify publish`, and hand
back the PR link and each feature you could not check.

## Key rules

- [Check a change](#check-a-change): find the feature in the index, read its map, drive what your
  change touches, run `done` with what you checked, then publish.
- [What counts as proof](#what-counts-as-proof): drive the path a user takes, and check an effect
  beyond the page.
- [Keep the map true](#keep-the-map-true): fix a map in the PR that finds it wrong.
- [Read the envelope](#read-the-envelope): branch on the exit code and `error.code`, never on the
  message.
- [Targets](#targets): check a change on a launch target.
- [Commands](#commands): read `--help` before you guess a flag.
- [Edit the skill and the registry](#edit-the-skill-and-the-registry): read the reference before you
  edit, and run `lint` after.

## References

- [Exit codes](references/exit-codes.md): when a command fails, what to do for its exit code and
  `error.code`.
- [The envelope](references/envelope.md): to read a field of a command's output, or to print one
  short line with `--brief`.
- [Edit the skill](references/edit-the-skill.md): before you edit this skill or a feature file.
- [Features](references/features.md): to find the feature your change touches, by area.

## Check a change

A feature file is a map of one feature, with no steps to run in order. Decide what your change needs
checked, and drive that.

1. In [Features](references/features.md), find each feature your change touches and each feature
   your task names. Read the file of each one.
2. Pick the target your task names, or the first launch target in the [Targets](#targets) table, and
   run the commands in its row. Expect from `up` or `attach`: `ok: true`, and the app's endpoints in
   `data.endpoints`. The run lasts until `down` or `detach`.
3. Run `bun verify doctor`. Expect: `data.passed: true`. When a check fails, fix its cause, and run
   `doctor` again.
4. Run `bun verify use --feature <feature>`. From the feature's map and
   [What counts as proof](#what-counts-as-proof), list the paths your change can affect. Drive each
   one with the commands under the map's "How to drive it", and with any other command that `--help`
   lists. Open each file a command lists in `evidence`. When a command fails, do what its row in
   [Exit codes](references/exit-codes.md) says.
5. Act on what you saw:
   - When the feature works, go on to step 6.
   - When your change broke the feature, fix the app's code. Then run `bun verify up --restart` and
     `bun verify doctor`, and drive the feature again.
   - When the map is wrong, or your change means to change what it describes, fix the map as
     [Keep the map true](#keep-the-map-true) says, and run `bun verify lint`.
   - In any other case, such as a `read-only` failure or a bug your change did not cause, go on to
     step 6, and say in `--not-reached` what you could not check and why.
6. Record the verdict. Finish each edit to the app's code first: after an edit, run
   `bun verify up --restart` and drive the feature again, or `done` warns with `stale-app`. Run
   `bun verify done --checked '<what you checked, and what you saw>'`. Add
   `--not-reached '<what you could not check, and why>'` when there is any, or pass it alone when
   you checked nothing. Each text holds 1,000 characters at most, and the report prints it, so write
   what a reviewer needs, and no secret. Expect: `ok: true`. When the envelope holds `warnings`, run
   the command in each `hint`, drive the feature again, and run `done` again: a warning you leave
   shows in the report.
7. Repeat steps 4 to 6 for each feature from step 1. When the [Targets](#targets) section or a map's
   "Gotchas" says to drive a feature last, drive it after every other one.
8. Run `bun verify report --human`. Expect: a block with a tick for each feature from step 1. A
   warning sign means the verdict has a warning, or has no `--checked` text.
9. End the run before you push, so the app holds no memory while the push's git hook runs:
   `bun verify down` after `up`, or `bun verify detach` after `attach`.
10. Push the branch, and open a PR for it when none is open: without one, `publish` fails and writes
    nothing. Run `bun verify publish`. Expect: `ok: true`. It writes the report into the PR's
    description, and fails with `check-failed` when the branch has no verdict. After a later commit
    or rebase, run it again, so the report says how far each verdict's commit is behind the head.

## What counts as proof

Keep these rules in every check. A verdict is your claim that you kept them.

- Drive the path a user takes. Use a query command to read state before and after that path, and
  never to make the change the user would make.
- Run `use --feature` before you drive a feature, so that its commands and evidence count towards
  its verdict.
- Run `doctor` before you drive, and act on its warnings.
- Cover each way in, and each of the success, cancel, error, empty and reload paths that the change
  can affect.
- Check an effect beyond the page, such as a stored row, a log line or a response.
- When a path can't be reached, name it in `done`, say what blocks it, and drive the closest path
  that can.

## Keep the map true

- When a map disagrees with the app, fix the map in the same pull request.
- When a change adds or changes behaviour, update the map in the same pull request.
- Keep a map at the level of behaviour, and short enough to drive without reading the source.
- Split a file when one of its sections needs its own preconditions.

Write in a map what a user can see, such as "the heading reads 'Order <id> placed'". Leave out a
value that only a fixture gives, such as a seeded record's ID or a row count after a known script,
and move a check of it to the repo's tests.

## Read the envelope

Each command prints one JSON envelope as its last line, or text with `--human`. Read `ok`, then
`data` on success, or `error.code` and `error.hint` on failure. Then read `warnings`: what the
command saw that may make its result mean less, such as a doctor that has not passed. A warning
never changes `ok` or the exit code. [The envelope](references/envelope.md) lists every field, and
what `--brief` prints.

When a command fails, find its exit code and `error.code` in [Exit codes](references/exit-codes.md),
and do what that row says.

## Targets

`bun verify up` starts a launch target's app from your worktree, and `bun verify down` stops it.
`bun verify attach` connects to an attach target, whose app runs apart from `bun verify` and never
holds your edits, and `bun verify detach` leaves it running.

`bun verify use --target <target>` points every later command at a target, and saves the choice in
this worktree's `.wringer/`. `--target` on one command points that command alone. With neither, a
command runs on the registry's first target.

<!-- repo: targets -->

| Target  | Start with                                                 | Access     | Notes                                                                                             |
| ------- | ---------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------- |
| `local` | `bun verify use --target local`, then `bun verify up`      | read-write | Starts boxxy offline on an empty store, with fakes for the clock, the worker, GitHub and notices. |
| `prod`  | the steps in [Check the deployed door](references/prod.md) | read-only  | The deployed public door. Only the `mcp` and `http` commands reach it.                            |

Check a change on `local`. `bun verify up --restart` starts it again on an empty store.

<!-- /repo -->

## Commands

Run `bun verify --help` for the list, with each command marked `[read]` or `[write]`, and
`bun verify <command> --help` for a command's flags. A group, such as `action`, lists its commands
with `bun verify <group> --help`. A read-only target refuses each `[write]` command except
`publish`. `use`, `done` and `report` are `[read]`, so they run on a read-only target. `up` and
`down` are `[read]` too, but start and stop the app.

- Write a negative number with `=`, as in `--offset=-5`.
- Pass an object as JSON text, as in `--filter '{"shelf":"top"}'`.

<!-- repo: commands -->

- Run each step of the owner or a session with `bun verify boxxy run <words>`, which runs the real
  `boxxy` CLI: `bun verify boxxy run item show @current`. `@current` stands for the current item.
  When a word starts with `-`, put `--` before the words, and each `bun verify` flag before the
  `--`: `bun verify boxxy run --get items -- item list --held`. `--stdin '<text>'` feeds a command
  that reads stdin. `bun verify boxxy run -- --help` lists the CLI's commands.
- Move time yourself: `bun verify action tick` runs one tick, and `--minutes` moves the clock first.
- File the item you drive with `bun verify action file-item`, which makes it current and closes the
  item before it. An item filed with `boxxy run -- item file` stays open, and a later tick can claim
  it: file it with `--held`, or close it.
- Run a whole attempt with `bun verify action run-session`. To act as the session yourself, run
  `bun verify action start-session`, then `attempt` and `hook` commands through `boxxy run`, then
  `bun verify action end-session --attempt <attempt>`.
- An `action` and a `boxxy` command reach `local` only.
- At step 10 of [Check a change](#check-a-change), publish as
  [Publish the report](references/publish.md) says: it reads the upload token.

<!-- /repo -->

## Edit the skill and the registry

<!-- repo: registry -->

[The registry](../../../apps/cli/src/test-utils/verify/verify-registry.ts) declares the targets,
actions, commands, doctor checks and features. CI runs `bun run verify:lint` on each PR.
[Verify maps](../../../docs/architecture/repo/verify-maps.md) describes the harness behind `local`.

<!-- /repo -->

When your change adds a feature, add it to the registry with a name, a summary and an area, and
write its file. Before you edit this skill or a feature file, read
[Edit the skill](references/edit-the-skill.md). After you change this skill, a feature file or the
registry, run `bun verify lint`. Fix each failure it reports, and read each warning.

**Reply:** the PR link that `bun verify publish` returned in `data.pr.url`, and each feature you
could not check, with the command that failed and its `error.code`, or what its map says and what
you saw.
