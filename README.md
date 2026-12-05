<div align="center">
  <h1>boxxy</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/cli"><img src="https://img.shields.io/npm/v/@boxxy/cli" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="./docs/architecture/overview.md">Architecture</a> •
    <a href="./docs/design/boxxy/README.md">Design docs</a> •
    <a href="./modules/rules/example/rules.yaml">Example rules</a>
  </p>
</div>

**boxxy** decides what your coding agents work on next, and counts what each task cost.

File a task, and boxxy walks it through triage, design, build and review, starting an agent for each
step through [atc](https://github.com/zgeoff/atc). Every step, token and dollar lands in
[pepys](https://github.com/zgeoff/pepys), so you can compare models, prompts and rules on the same
kind of work.

## Install

```sh
bun add @boxxy/cli @boxxy/server
```

See the [server README](./apps/server/README.md) for its config and tokens.

## Usage

### Run the fleet

```sh
export BOXXY_URL=https://boxxy.example.com

boxxy status
boxxy item list --state ready
boxxy item release i-42
```

### Write the rules

```yaml
pipelines:
  standard:
    - phase: build
      maxAttempts: 2
      timeoutMinutes: 180
      on:
        built: next
        blocked: { hold: blocked }
    - phase: review
      on:
        passed: { end: reviewed }
        changes-requested: { to: build, max: 3, resume: true }

limits:
  - { name: workers, max: 7, counts: {} }
```

## Features

- **[Rules in git](./docs/decisions/0003-rules-in-git-levers-as-facts.md):** boxxy runs only rules
  that merged, so every change to how work flows went through review.
- **[No migrations](./docs/architecture/work/pipeline.md):** boxxy works out where each task stands
  from its history, so a rules change moves every waiting task at once.
- **[Review sends it back](./docs/architecture/work/sessions.md):** when review asks for changes,
  boxxy wakes the same build session to fix them.
- **[It merges for you](./docs/architecture/interfaces/github.md):** once every required check is
  green, boxxy merges the pull request, and you can ask it to wait for your sign-off.
- **[Every dollar counted](./docs/architecture/interfaces/facts-and-pepys.md):** each change is a
  fact in pepys, which reports what a task cost and how long it spent in each stage.
- **[It finds you](./docs/architecture/work/notices.md):** when a task needs you, the notice arrives
  as an atc message in the session you choose.

## Documentation

boxxy is 20 packages in one Bun workspace. Find what each one does in the
[layout](./docs/architecture/repo/layout.md). Read [docs/](./docs/architecture/overview.md) for the
architecture, the designs and the decisions, and [AGENTS.md](./AGENTS.md) for the checks and the
rules for working in this repo.
