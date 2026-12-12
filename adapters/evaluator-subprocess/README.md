<div align="center">
  <h1>@boxxy/evaluator-subprocess</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/evaluator-subprocess"><img src="https://img.shields.io/npm/v/@boxxy/evaluator-subprocess" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/evaluator-subprocess** runs each boxxy version's evaluator in a Bun child process and kills
the process if the evaluator exceeds its time limit.

## Install

Use Bun 1.3 or newer.

```sh
bun add @boxxy/evaluator-subprocess @zgeoff/std
```

## Usage

```ts
import { createSubprocessHost } from '@boxxy/evaluator-subprocess';
import { systemClock } from '@zgeoff/std';

const host = createSubprocessHost({ clock: systemClock });
```

## Features

- **[Deployment code](../../docs/architecture/deployment/evaluator-isolation.md#deployment-code):**
  Run each version’s code in its own evaluator process.
- **[Timeouts](../../docs/architecture/deployment/evaluator-isolation.md#evaluator-failures):** The
  host kills the process when a request times out.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
