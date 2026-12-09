<div align="center">
  <h1>@boxxy/kit</h1>

  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/kit.md">Documentation</a>
  </p>
</div>

**kit** holds the declarations a boxxy deployment and a plug-in are written with: steps, workers,
recipes, functions, processes, flows, item types, sources, limits, pools, plug-ins and deployments,
and the check of a deployment. The types refuse a recipe that a deployment could never run, and the
check finds the faults the types can't see, except the two that need a server install.

## Install

Install the package and zod from [npm](https://www.npmjs.com/package/@boxxy/kit) with Bun. A
plug-in's server entry imports `@boxxy/kit/server` from the same package:

```bash
bun add @boxxy/kit zod
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { defineFunction, defineRecipe, defineStep, fn } from '@boxxy/kit';
import { z } from 'zod';

const check = defineStep({
  name: 'check',
  input: z.object({ text: z.string() }),
  outcomes: {
    passed: z.object({}),
    'changes-requested': z.object({ findings: z.string().array() }),
  },
});

const lengthCheck = defineFunction({
  name: 'length-check',
  step: check,
  settings: z.object({ maxWords: z.number() }),
});

export const checkV1 = defineRecipe(check, {
  name: 'check-v1',
  worker: fn(lengthCheck),
  settings: { maxWords: 200 },
  attempts: 1,
  timeoutMinutes: 5,
});
```

## Features

- `defineStep` and `extendStep`, which adds optional fields and outcomes to a step under its name.
- `defineWorker` and `deploymentFile`, which marks a setting that names a file in the deployment.
- `defineRecipe`, which binds a step to a worker with its settings, attempts and timeout.
- `defineFunction`, `fn`, `defineProcess` and `proc`, which run a function or a process as a worker.
- `defineFlow`, `defineItemType`, `defineSource`, `defineLimit` and `definePool`, which declare
  flows, route items to them, file items, and cap and queue runs.
- `definePlugin` and `defineDeployment`, which gather declarations under a name.
- `checkDeployment`, which returns every fault in a deployment at once, or its checked form.
- `hostFunction`, from `@boxxy/kit/server`, which gives a function its body.
- `Input`, `Outcome`, `Settings`, `Item`, `Message` and `Report`, which read back a type.
