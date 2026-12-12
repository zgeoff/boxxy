<div align="center">
  <h1>@boxxy/model</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/model"><img src="https://img.shields.io/npm/v/@boxxy/model" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/records/facts-and-delivery.md">Documentation</a>
  </p>
</div>

**model** holds the facts boxxy records, each with a zod schema, and the types boxxy's packages
share.

Each fact says one thing that happened to an item, a run, an attempt or a deployment version. Every
field's schema describes what the field means, so a consumer that reads the record can check a fact
and read its meaning from the same schema.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/model) with Bun:

```bash
bun add @boxxy/model
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { factSchema } from '@boxxy/model';

const result = factSchema.safeParse(JSON.parse(line));

if (result.success && result.data.type === 'attempt.settled') {
  console.log(result.data.attempt.attemptId, result.data.usage);
}
```

## Features

- `factSchema`, which parses any fact and picks its type from the `type` field, and one schema per
  fact type, such as `attemptSettledSchema`.
- `Fact` and one type per fact, each derived from its schema.
- The parts a fact names: `RunRef`, `AttemptRef`, `RanWith`, `Usage`, `ModelUsage` and `Settled`,
  each with its schema.
- `HistoryEntry`, one entry in an item's history, and `FactSink`, the port a fact sink implements.
