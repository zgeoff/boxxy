# session-commands

A worker session uses the `boxxy attempt` commands inside its attempt. It reads the attempt and the
close-out it must send, reads other items of its repo, stores progress notes, records evidence for
the item's acceptance lines, and sends its close-out. boxxy proves which session calls from the
machine it runs on, so a session's commands take no attempt ID. The owner's commands `attempt get`
and `attempt transcript` do take one.

## Sub-features

- current: `attempt current` shows the session's attempt, its item, its input and the JSON schema of
  the close-out its phase takes.
- notes: `attempt note` stores a note and prints its number. `boxxy attempt get` shows the notes.
  After the attempt settles, `attempt note` refuses, and says the attempt is over.
- repo items: `attempt list-items` lists the items of the session's repo, held items left out, and
  `attempt show-item` shows one.
- evidence: `attempt evidence --kind test` records what the session observed, and prints an ID to
  cite in the close-out. For `--kind check` and `--kind verdict` the server reads the result from
  the pull request's head on GitHub: it records a passed one with that head, records a check with no
  run yet as `pending`, and refuses one that failed or that the report lacks. Can't be driven: a
  failed check, because `action seed-checks` seeds only passed ones.
- close-out: `attempt close-out` reads JSON from stdin, and refuses a body the phase's schema
  rejects, with each problem.
- transcript: `attempt transcript` prints the saved transcript of an attempt.
- hooks: `hook session-start` binds the session, and `hook post-tool-use` links a pull request.

## How a user reaches it

- A worker session runs each command in its workspace. The session-start hook prints a guide that
  names them.
- The owner reads an attempt with `boxxy attempt get <attempt>` and
  `boxxy attempt transcript <attempt>`.

## How to drive it

```wringer
bun verify action file-item --title "Read the system theme"
bun verify action start-session
bun verify boxxy run attempt current
bun verify boxxy run -- attempt note --text "Read the settings code."
bun verify boxxy run -- attempt list-items --text theme
bun verify boxxy run -- attempt evidence --kind test --ref "theme.test.ts: follows the system" --observed "12 passed"
bun verify boxxy run attempt close-out --stdin '{"result":{"kind":"accepted"},"set":{"designMode":"agent"},"relations":[],"friction":[]}'
```

- `action start-session` claims the current item and binds the session, and answers the attempt's ID
  and phase. Each `attempt` and `hook` command then runs as that session.
- After the close-out, settle the attempt with `bun verify action end-session --attempt <attempt>`,
  and read it with `bun verify boxxy run attempt get <attempt>`.
- The close-out above fits triage. For another phase, take the body's shape from `closeOut.schema`
  in the answer of `attempt current`.
- To record a check or a verdict, the item needs a linked pull request with checks. In a build
  session, run `bun verify action open-pull-request` and `bun verify action seed-checks`, and link
  the pull request as the hook does:
  `bun verify boxxy run hook post-tool-use --stdin '<the hook payload of a gh pr create that printed the pull request URL>'`.
  The seeded head has the passed check `pr / checks`, a passed verify gate and a report that lists
  the feature `file-item`.

## Gotchas

- After `action run-session` or `action end-session`, the commands still run as that session, whose
  attempt is over: the reads work, and each write is refused.
- `attempt evidence --kind check` refuses an item with no pull request, and says to record a test or
  a live-check.
- A `--stdin` value is one shell word. Put the JSON in single quotes.
