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
recipes, functions, processes, flows, item types, sources, limits, pools, plug-ins and deployments.

Each `define*` function returns plain typed data, so the types refuse a recipe that a deployment
could never run, such as one whose settings break its worker's settings schema.

## Install

The package is private to the boxxy repo until its first release. Inside the workspace, depend on it
with `"@boxxy/kit": "workspace:*"`.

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

A plug-in's server entry hosts the function's body with `hostFunction` from `@boxxy/kit/server`.

## Features

- `defineStep` and `extendStep`, which adds optional fields and outcomes to a step under its name.
- `defineWorker` and `deploymentFile`, which marks a setting that names a file in the deployment.
- `defineRecipe`, which binds a step to a worker with its settings, attempts and timeout.
- `defineFunction` and `fn`, and `defineProcess` and `proc`, which run a function or a process as a
  recipe's worker.
- `defineFlow`, `defineItemType`, `defineSource`, `defineLimit` and `definePool`, which declare
  flows, route items to them, file items, and cap and queue runs.
- `definePlugin` and `defineDeployment`, which gather declarations under a name.
- `hostFunction`, from `@boxxy/kit/server`, which gives a function its body.
- `Input`, `Outcome`, `Settings`, `Item`, `Message` and `Report`, which read back a type.
