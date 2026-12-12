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

Install the adapter and clock with Bun 1.3 or newer.

```sh
bun add @boxxy/evaluator-subprocess @zgeoff/std
```

```ts
import { createSubprocessHost } from '@boxxy/evaluator-subprocess';
import { systemClock } from '@zgeoff/std';

const host = createSubprocessHost({ clock: systemClock });
```

See what an evaluator receives in [Deployment code](../../docs/architecture/deployment/evaluator-isolation.md#deployment-code)
and when the host kills its child process in [Evaluator failures](../../docs/architecture/deployment/evaluator-isolation.md#evaluator-failures).
