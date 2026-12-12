<div align="center">
  <h1>@boxxy/model</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/model"><img src="https://img.shields.io/npm/v/@boxxy/model" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/model** defines the types that boxxy's packages share and a zod schema for each kind of
fact boxxy records.

Each fact says one thing that happened to an item, a run, an attempt or a deployment version. Every
field's schema describes what the field means, so a consumer that reads the record can check a fact
and read its meaning from the same schema.

## Install

Use Bun 1.3 or newer.

```bash
bun add @boxxy/model
```

## Usage

```ts
import { factSchema } from '@boxxy/model';

const result = factSchema.safeParse(JSON.parse(line));

if (result.success && result.data.type === 'attempt.settled') {
  console.log(result.data.attempt.attemptId, result.data.usage);
}
```

## Features

- **[Facts](../../docs/architecture/records/facts-and-delivery.md):** Parse facts by type and use
  their shared schemas.
- **[History](../../docs/architecture/work/flow-replay.md#keys-and-recorded-results):** Read the
  history entry types that the engine replays.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
