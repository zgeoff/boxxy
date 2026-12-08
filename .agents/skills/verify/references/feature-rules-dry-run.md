# rules-dry-run

Before the owner changes the rules, `boxxy rules dry-run <file>` shows where each open item would
stand under a rules file. The server loads the file as it would load the live rules, and writes
nothing.

## Sub-features

- loaded: for a file that loads, the answer has `kind: loaded`, the version of the rules, how many
  items would move, and each open item with its position now and its position under the file.
- rejected: for a file that does not load, the CLI exits 1 and prints `kind: rejected` with each
  rejection: the file, the path inside it and the reason.
- unreadable: for a file the CLI cannot read, it exits 1 and names the file.
- live rules: `boxxy status` shows the version and commit of the rules in use under `rules`, and the
  last rejected load.

## How a user reaches it

- The owner runs `boxxy rules dry-run` with the path of a `rules.yaml`, whose prompts sit in the
  folder beside it.

## How to drive it

```wringer
bun verify action file-item --title "Follow the system theme"
bun verify boxxy run rules dry-run modules/rules/example/rules.yaml
bun verify boxxy run rules dry-run package.json
bun verify boxxy run status
```

- The first dry run loads the example rules, which the local server already runs, so the item shows
  `moved: false`. The second gives a file that is no rules file. The CLI exits 1, so `boxxy run`
  fails with `check-failed`, and its message holds the rejections, each with its file, path and
  reason.
- To see an item move, dry-run a copy of the example rules with a phase removed from the pipeline
  the item stands in.

## Gotchas

- The path is relative to the repo root, where `bun verify` runs the CLI.
- From `action hold-at-signoff` until the next `action file-item`, the server runs rules with a
  merge phase, so a dry run of the example rules shows that item as moved. Run `action file-item`
  first, as the commands above do, to get the usual rules back.
