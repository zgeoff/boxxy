# rules-dry-run

Before changing the rules, the owner runs `boxxy rules dry-run <file>` to see where each open item
would stand under a rules file. The server loads the file as it would load the live rules, and
writes nothing.

## Sub-features

- loaded: for a file that loads, the answer gives the version of the rules, how many items would
  move, and each open item with its position now and its position under the file.
- rejected: the CLI refuses a file that does not load, and lists each rejection: the file, the path
  inside it and the reason.
- unreadable: the CLI refuses a file it cannot read, and names the file.
- live rules: `boxxy status` shows the version and commit of the rules in use under `rules`, and the
  last rejected load. Can't be driven: the last rejected load, because the harness always reports
  none.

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

- The first dry run loads the example rules, which the local server already runs, so the item does
  not move. The second gives a file that is no rules file, and the failure of `boxxy run` holds the
  rejections.
- To see an item move, dry-run a copy of the example rules with a phase removed from the pipeline
  the item stands in.

## Gotchas

- The path is relative to the repo root, where `bun verify` runs the CLI.
- From `action hold-at-signoff` until the next `action file-item`, the server runs rules with a
  merge phase, so a dry run of the example rules shows that item as moved. Run `action file-item`
  first, as the commands above do, to get the usual rules back.
