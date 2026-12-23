# Working in boxxy

boxxy decides which task a fleet of coding agents works on next, and measures what each task costs.
Make one change, from one task, and build what the task specifies. Describe what you built in the
architecture docs, and rewrite each sentence that your change makes false. Hand back an open pull
request with green CI: watch its checks after each push, and fix each failure. Don't merge it:
boxxy merges the pull requests of its own items once their checks pass, and the repo owner merges
the rest.

These mistakes cost the most here:

- code in a package that the [layout](docs/decisions/0016-layout.md) doesn't allow;
- a behaviour change with no change to the doc that describes the behaviour;
- anything private pushed to this public repo.

## Vision

Aim every design, build and review decision at these goals:

- boxxy carries work from a request to a result, however long it takes and whatever restarts along the way.
- boxxy runs any workflow. Its core knows steps, runs and concurrency limits, and leaves agents, reviews and model usage limits to the workers and the deployment.
- A step that can't run now waits and carries on from where it was. boxxy never repeats or throws away finished work unless someone asks it to.
- Nothing waits in silence. You can always see why an item is where it is, and what would move it.
- Your process is code. You can change it, try the change on real past work, and compare what each version cost.
- Anything a person can do in boxxy, an agent with the same permissions can do too.

## Key rules

- [Before you start](#before-you-start): read the task's issue and the architecture doc for the
  part it changes, and load the skills your work needs.
- [Layout](#layout): follow the layout doc. Code under `modules/` and `libs/` does no I/O.
- [Docs and decisions](#docs-and-decisions): change a doc in the same PR as the code.
- [Verify before you hand off](#verify-before-you-hand-off): check each feature your change
  touches with `bun verify`, and publish the report.
- [Packages](#packages): one exact version per dependency, in the root catalog.
- [Checks](#checks): rerun the tests you work on, and leave the rest to the pre-push hook and CI.
- [Commits and pull requests](#commits-and-pull-requests): Conventional Commits, one PR per
  change, no attribution lines.
- [Public repo](#public-repo): nothing from your machine or anyone's private setup.

## Before you start

- When the task names an issue, read it and each doc it links.
- Read the architecture doc under `docs/architecture/` for each part your change touches. For a
  part with no architecture doc, read its code.
- When the task names a pull request or an issue it depends on, check with `gh` that the pull
  request has merged, or that the issue is closed as completed. When it isn't, stop: open no pull
  request, and name that work in your reply.
- Load the skill for the work before you start it. The shared skills are in your agent's own
  install. This repo's own skills are in `.agents/skills/`, and `.claude/skills` links to that
  folder:

  | Skill                               | Load before                                                   |
  | ----------------------------------- | ------------------------------------------------------------- |
  | `docs-writing`                      | writing or editing any committed prose, a design doc included |
  | `code-style`                        | writing, reviewing or renaming code                           |
  | `testing` and `project-testing`     | writing or reviewing a test                                   |
  | `ci-design` and `project-ci-design` | changing a workflow, a job or a trigger                       |
  | `verify`                            | checking a change in the running app                          |

- The shared skills come from [zgeoff/skills](https://github.com/zgeoff/skills). When one is
  wrong, say so in your PR description.
- You may edit `verify`, `project-testing` and `project-ci-design`: the repo owns them. The
  `project-` skills hold this repo's commands and the shared rules they replace.

## Layout

Follow [the layout decision](docs/decisions/0016-layout.md) for packages, folders and imports, and
read it before you add a package, a file or an import. The workspace has these kinds of package:

- `apps/`: the programs. They build the adapters and pass them in.
- `modules/`: the domain logic. A module reads no files, starts no processes, makes no network
  calls, and reads neither the clock nor the environment. It gets time and settings as arguments.
- `adapters/`: one package for each outside system, such as git.
- `libs/`: types, schemas and pure helpers that two or more packages use, such as
  `@boxxy/content-hash`. A lib does no I/O, the same as a module.
- `packages/`: deployed packages, which another repo's deployment installs. A deployed package
  imports libs only.
- `plugins/`: plug-ins, each for one outside system or one kind of work. A plug-in imports libs and
  other plug-ins only, and only another plug-in or an example imports a plug-in.
- `examples/`: deployments that the repo's tests drive. An example imports libs, plug-ins and
  deployed packages.

These checks enforce the layout in CI:

- `turbo boundaries` fails on an import that the package's `turbo.json` tag doesn't allow.
- The `zgeoff/import-zones` lint rule fails an import of a library that `.oxlintrc.json` lists from
  a package it doesn't list for that library, and fails when a file in `modules/` or `libs/` imports
  a Node module for files, processes or the network. To add a third-party library, list it and the
  packages that may import it in `.oxlintrc.json` in the same PR.
- oxlint's `no-restricted-globals` rule fails on any use of `Date`, `process` or `Bun` in
  `modules/` and `libs/`.

When a check fails, move the code to the package the layout names. Never add an exception to a rule:
the checks keep the domain logic free of I/O, and
[decision 0016](docs/decisions/0016-layout.md) records why.

## Docs and decisions

- **Change a doc in the same PR as the code that changes what it says.** When your change makes a
  sentence in an architecture doc false, rewrite that sentence in that PR.
- `docs/architecture/` describes the built system, in the present tense. When your change alters
  how a part behaves, update the architecture doc that owns that part.
- Each fact has one doc that owns it. Link to that doc. Never copy the fact.
- `docs/decisions/` holds the decision records. Each one records a choice the owner made, so add,
  change or remove one only when your task asks for it.
  - Copy the shape of the newest record. Give it the next free four-digit number. Date it with the
    day the owner made the choice, in `YYYY-MM-DD` form: the date the task gives, or today when it
    gives none.
  - To change a decision, edit its record in place, and add an `Updated: YYYY-MM-DD` line under its
    date.
  - Remove a record only when the task asks, and only when the thing it decides about no longer
    exists.

## Verify before you hand off

Before you hand off a change to boxxy's code, load the `verify` skill, check each feature the change
touches with `bun verify`, and publish the report to the pull request. When your change touches no
feature, such as a docs change, say so in your reply.

## Packages

- Pin every external version once, exactly, in the root `workspaces.catalog`. In a package, write
  `"catalog:"` for an external dependency and `"workspace:*"` for another `@boxxy/*` package.
- Install with the Bun version in `packageManager`. Another version rewrites unrelated lines of
  `bun.lock`.
- When you add a first-party package, such as one from `@zgeoff/`, `@impz/` or `@pepys/`, add its
  full name to `minimumReleaseAgeExcludes` in `bunfig.toml`. Renovate bumps these packages as soon
  as they publish, and without the entry `bun install` refuses the bump. Write the full name: a
  scope pattern such as `@zgeoff/*` lets nothing through.
- Never ignore an audit finding to get past CI's dependency audit.

## Checks

- Rerun the test files you're working on by naming them. The pre-push hook runs the related tests of
  the files you push, so don't run `bun run test:related` by hand first. Leave folders, lanes and
  whole suites to CI, because on a small host they are slow and can time out tests your change
  didn't break. `bun run test` runs `rig unit`, which runs the tests in random order with no
  isolation between the files of a worker. It runs every test outside `e2e/`, `evals/` and
  `bench/`.
- Run `bun run lint` and `bun run typecheck` over the whole repo before a push, and fix every
  failure.
- `bun run check:docs` runs the docs checks. `bun run bench` runs the benchmarks through
  `rig bench`. CI does not run the benchmarks.
- `bun run lint:full` adds the type-aware pass and the type check. oxlint runs both through
  `tsrs-lint`, which `tsrs` ships, in fast mode (`TSRS_FAST=1`). Leave it to CI: it can run out of
  memory on a small host.
- lefthook fixes the staged files before a commit. Before a push, it lints the files your branch
  changes, runs the format check, the type check, the tests beside the changed files and
  `turbo boundaries`, and runs the docs checks when you push a Markdown file. Fix what it reports.
- CI runs the audit, the knip dead-code check, the type-aware lint and `bun run test` on every pull
  request.

## Commits and pull requests

- Bring each change to `main` through a pull request from its own branch. Open it with the repo's
  pull request template.
- Write each commit message and PR title as a
  [Conventional Commit](https://www.conventionalcommits.org/). Start the subject in lowercase, use
  the imperative ("add X", never "added X"), and keep the whole first line to 72 characters or
  fewer. CI checks the PR title against these rules, because a squash merge makes it the commit
  subject.
- Add no attribution lines: no co-author trailers and no generator notes.

## Public repo

Everything pushed here is public, including commit messages and PR descriptions.

- Leave out home directory paths, host names, private network names and cloud account details.
- Leave out people's names, spend figures and account details.
- Leave issue tracker ids out of docs, skills and code comments. A PR description may name the
  item it builds.
- In tests and fixtures, use invented values, such as `/tmp/boxxy-test` for a path.
- Before each commit, search the staged diff:

  ```bash
  git diff --cached | grep -nE 'sk-ant|GOCSPX|AGE-SECRET-KEY|ops_|/home/|\.ts\.net'
  ```

  Remove each match. Search your PR description for the same strings before you open the PR. When a
  match is already in a commit on your branch, rewrite that commit before you push.

**Reply:** the pull request link, its CI state, and each feature you could not verify, and why; or,
when unmerged work blocked you, that pull request or issue.
