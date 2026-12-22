<div align="center">
  <h1>@boxxy/worker-process</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/worker-process"><img src="https://img.shields.io/npm/v/@boxxy/worker-process" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/worker-process** runs commands for boxxy steps and parses their results.

## Install

Use Bun 1.5 or newer and Git. Install the worker in the server and each plug-in that hosts a
command.

```bash
bun add @boxxy/worker-process
```

## Usage

```ts
import { hostProcess } from '@boxxy/worker-process/server';

export const lintBody = hostProcess(lintCheck, {
  command: () => ['bun', 'run', 'lint'],
  env: () => ({ PATH: '/usr/bin:/bin' }),
  outcome: async (_folder, exit) => ({
    result:
      exit.code === 0
        ? { outcome: 'passed', value: {} }
        : { outcome: 'changes-requested', value: { findings: [exit.stdout] } },
  }),
});
```

```ts
import { startSpawn } from '@boxxy/spawn-subprocess';
import { workerProcess } from '@boxxy/worker-process/server';
import { systemClock } from '@zgeoff/std';

const plugin = workerProcess(
  { root: '/var/lib/boxxy/processes', processes: [lintBody] },
  { clock: systemClock, spawn: startSpawn, gitEnv: process.env },
);
```

## Features

- **[Work folders](../../docs/architecture/work/attempts.md#claims-and-worker-calls):** Use a
  worktree for a repo-backed run and an empty folder otherwise.
- **[Cancellation](../../docs/architecture/work/attempts.md#cancellation-and-retry):** Kill the
  command’s process group.

## Configuration

Set the root folder and hosted processes in the [worker options](./src/server/types.ts).

## Documentation

Read the [boxxy documentation](../../docs/README.md).
