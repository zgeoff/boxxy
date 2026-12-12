<div align="center">
  <h1>@boxxy/sink-jsonl</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/sink-jsonl"><img src="https://img.shields.io/npm/v/@boxxy/sink-jsonl" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/records/facts-and-delivery.md">Documentation</a>
  </p>
</div>

Keep boxxy's record in a file: each fact becomes one line of a JSON-lines file.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/sink-jsonl) with Bun, in the
server install, at the version of its other `@boxxy/*` packages:

```bash
bun add @boxxy/sink-jsonl
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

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

- The sink `jsonl-file` appends each fact of a batch as one JSON line, in sequence order.
- It answers `stored` only after the batch is flushed to disk, and `retry` when the write fails.
- It creates no folder: create the folder of `path` before the server starts.

Read [sink batches](../../docs/architecture/records/facts-and-delivery.md#sink-batches) for how sinks read batches
and when delivery can repeat.
