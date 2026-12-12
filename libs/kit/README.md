<div align="center">
  <h1>@boxxy/kit</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/kit"><img src="https://img.shields.io/npm/v/@boxxy/kit" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/deployment/versions.md#admission-and-live-contracts">Documentation</a>
  </p>
</div>

Write a boxxy deployment and its plug-ins as typed declarations. The types refuse a recipe that a
deployment could never run, and `checkDeployment` finds the faults that need no server install.

## Install

Install the package and zod from [npm](https://www.npmjs.com/package/@boxxy/kit) with
[Bun](https://bun.sh) 1.3 or newer:

```bash
bun add @boxxy/kit zod
```

## Usage

Route an item type to `reviewFlow`, add a pool for `check`, and install a plug-in that hosts
`checker`. Follow the [example deployment](../../examples/deployment/README.md) for the rest.

```ts
import { defineFlow, defineRecipe, defineStep, defineWorker, end, hold } from '@boxxy/kit';
import { z } from 'zod';

const check = defineStep({
  name: 'check',
  input: z.object({ text: z.string() }),
  outcomes: { passed: z.object({}), failed: z.object({ findings: z.string().array() }) },
});
const checkV1 = defineRecipe(check, {
  name: 'check-v1',
  worker: defineWorker({ name: 'checker', settings: z.object({}) }),
  settings: {},
  attempts: 1,
  timeoutMinutes: 5,
});
export const reviewFlow = defineFlow({
  name: 'review',
  input: z.object({ text: z.string() }),
  steps: { check },
  recipes: { check: checkV1 },
  async run(item, steps) {
    const checked = await steps.check.start('check/1', { text: item.fields.text });

    return checked.outcome === 'passed' ? end('passed') : hold(checked.value.findings.join('; '));
  },
});
```

## Features

- `defineStep`, `extendStep`, `defineWorker` and `defineRecipe`, which bind a step to a worker.
- `defineFunction`, `fn`, `defineProcess` and `proc`, which run a function or a process as a worker.
- `defineFlow`, with `end`, `hold` and `first`, which orders an item's work and races its runs.
- `defineItemType`, `defineSource`, `defineLimit` and `definePool`, which file, cap and queue work.
- `definePlugin`, `defineDeployment` and `checkDeployment`, which gather declarations under a name
  and return every fault in a deployment at once.
- `defineReporter`, `hostFunction` and `hostReporter`, which deliver a flow's reports and host a
  function or a reporter from `@boxxy/kit/server`.
- `Input`, `Outcome`, `Settings`, `Item`, `Message` and `Report`, which read back a type.
