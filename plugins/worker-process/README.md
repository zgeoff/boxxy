<div align="center">
  <h1>@boxxy/worker-process</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/worker-process"><img src="https://img.shields.io/npm/v/@boxxy/worker-process" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/work/attempts.md#claims-and-worker-calls">Documentation</a>
  </p>
</div>

Run a step as a command, such as a linter or a test suite, in its own git worktree, and turn the
command's exit code, output and reports into the step's outcome.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/worker-process) with Bun, in the
server install and in each tool plug-in that hosts a command, at the version of their other
`@boxxy/*` packages:

```bash
bun add @boxxy/worker-process
```

The package runs on [Bun](https://bun.sh) 1.3 or newer, with git on the server's `PATH`.

## Usage

Declare the process with the kit's `defineProcess`, and run it through `proc` in a deployment's
recipe. In the tool plug-in's `/server` entry, give the command, its environment and the callback
that reads its result with `hostProcess`:

```ts
import { hostProcess } from '@boxxy/worker-process/server';

export const lintBody = hostProcess(lintCheck, {
  command: () => ['bun', 'run', 'lint'],
  env: () => ({ PATH: '/usr/bin:/bin' }),
  outcome: async (folder, exit) => ({
    result:
      exit.code === 0
        ? { outcome: 'passed', value: {} }
        : { outcome: 'changes-requested', value: { findings: [exit.stdout] } },
  }),
});
```

In the server install, pass each body in `processes`, and set `root` to the folder the worker keeps
its worktrees in:

```ts
import { workerProcess } from '@boxxy/worker-process/server';

const plugin = workerProcess({ root: '/var/lib/boxxy/processes', processes: [lintBody] });
```

## Features

- Each command gets only the environment its `env` returns.
- Each attempt runs in a fresh worktree of the run's repo, and records the commit it started at. A
  run that names no repo gets an empty folder.
- `outcome` can report the models a command called, as the attempt's usage.
- `stop` kills the command and every process it started.
