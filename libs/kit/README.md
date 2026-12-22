<div align="center">
  <h1>@boxxy/kit</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/kit"><img src="https://img.shields.io/npm/v/@boxxy/kit" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/kit** defines typed steps, recipes and flows for boxxy deployments.

## Install

Use Bun 1.5 or newer.

```bash
bun add @boxxy/kit zod
```

## Usage

```ts
import { defineFlow, defineRecipe, defineStep, defineWorker, end } from '@boxxy/kit';
import { z } from 'zod';

const check = defineStep({
  name: 'check',
  input: z.object({ text: z.string() }),
  outcomes: { passed: z.object({}) },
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
  async run({ fields }, steps) {
    await steps.check.start('check/1', { text: fields.text });
    return end('passed');
  },
});
```

## Features

- **[Checks](../../docs/architecture/deployment/versions.md):** Find declaration faults, such as a
  source on an event that no plug-in feeds.
- **[Sources](../../docs/architecture/work/item-sources.md):** Declare an event on a plug-in and a
  source on it, and let the plug-in's `/server` entry feed the event with a `Feed`.

## Documentation

See the [docs](../../docs/README.md) and [example](../../examples/deployment/README.md).
