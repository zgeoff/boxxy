<div align="center">
  <h1>@boxxy/sink-jsonl</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/sink-jsonl"><img src="https://img.shields.io/npm/v/@boxxy/sink-jsonl" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

Keep boxxy's record in a file: each fact becomes one line of a JSON-lines file.

## Install

Use Bun 1.3 or newer.

```bash
bun add @boxxy/sink-jsonl
```

## Usage

```ts
import { startServer } from '@boxxy/server';
import { sinkJsonl } from '@boxxy/sink-jsonl/server';

const server = await startServer({
  ...parts,
  plugins: [sinkJsonl({ path: '/var/lib/boxxy/facts.jsonl' })],
});
```

## Features

- **[Facts](../../docs/architecture/records/facts-and-delivery.md#sink-batches)**. Append facts in
  sequence order and acknowledge the batch after flushing.

## Configuration

Choose an output file in an existing folder. See [the sink options](./src/server/sink-jsonl.ts).

## Documentation

Read the [boxxy documentation](../../docs/README.md).
