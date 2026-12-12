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

Write typed declarations for a boxxy deployment and its plug-ins. TypeScript checks each recipe's
worker settings. Run `checkDeployment` to find duplicate names and recipes with unlisted workers.

## Install

Use [Bun](https://bun.sh) 1.3 or newer to install the package and zod from
[npm](https://www.npmjs.com/package/@boxxy/kit).

```bash
bun add @boxxy/kit zod
```

## Usage

Route an item type to `reviewFlow`, add a pool for `check`, and install a plug-in that hosts
`checker`. Finish with the [example deployment](../../examples/deployment/README.md).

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

- Bind a step to a worker with `defineStep`, `extendStep`, `defineWorker` and `defineRecipe`.
- Run a function or a process as a worker with `defineFunction`, `fn`, `defineProcess` and `proc`.
- Order an item's work and race its runs with `defineFlow`, `end`, `hold` and `first`.
- File, cap and queue work with `defineItemType`, `defineSource`, `defineLimit` and `definePool`.
- Gather declarations under a name with `definePlugin` and `defineDeployment`. Use `checkDeployment`
  to get every fault in a deployment at once.
- Deliver a flow's reports with `defineReporter`. Host a function or a reporter with `hostFunction`
  or `hostReporter` from `@boxxy/kit/server`.
- Get the corresponding types with `Input`, `Outcome`, `Settings`, `Item`, `Message` and `Report`.
