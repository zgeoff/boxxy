<div align="center">
  <h1>boxxy</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/cli"><img src="https://img.shields.io/npm/v/@boxxy/cli" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="./docs/design/boxxy/README.md">Design docs</a> •
    <a href="./modules/rules/example/rules.yaml">Example rules</a>
  </p>
</div>

**boxxy** orchestrates my coding agents ^_^

It ties my whole ecosystem together:

- [atc](https://github.com/zgeoff/atc) wrangles the agent sessions.
- [impz](https://github.com/zgeoff/impz) gives each session a machine of its own.
- [noslop](https://github.com/zgeoff/noslop) reviews what the agents write.
- [wringer](https://github.com/zgeoff/wringer) checks that it works.
- [pepys](https://github.com/zgeoff/pepys) keeps the receipts.

boxxy is being rebuilt around a small core that knows nothing about software work. The
[design](./docs/design/boxxy/README.md) describes the rebuild, and the rest of this README describes
the code on `main`, which the rebuild replaces.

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

- **[Rules in git](./docs/decisions/0003-deployment-in-git-levers-as-facts.md):** boxxy runs only
  rules that merged, so every change to how work flows went through review.
- **No migrations:** boxxy works out where each task stands from its history, so a rules change
  moves every waiting task at once.
- **Review sends it back:** when review asks for changes, boxxy wakes the same build session to fix
  them.
- **It merges for you:** once every required check is green, boxxy merges the pull request, and you
  can ask it to wait for your sign-off.
- **Every dollar counted:** each change is a fact in pepys, which reports what a task cost and how
  long it spent in each stage.
- **It finds you:** when a task needs you, the notice arrives as an atc message in the session you
  choose.

## Documentation

boxxy is 20 packages in one Bun workspace. Find what each one does in the
[layout](./docs/architecture/repo/layout.md). Read the [design](./docs/design/boxxy/README.md) for
the rebuild, [docs/decisions/](./docs/decisions/) for the decisions, and [AGENTS.md](./AGENTS.md)
for the checks and the rules for working in this repo.
