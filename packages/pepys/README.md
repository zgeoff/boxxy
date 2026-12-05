<div align="center">
  <h1>@boxxy/pepys</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/pepys"><img src="https://img.shields.io/npm/v/@boxxy/pepys" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/interfaces/facts-and-pepys.md">Documentation</a>
  </p>
</div>

**pepys** connects boxxy to pepys: the plug-in that stores boxxy's facts, the sink that sends them,
and the reader that asks for boxxy's reports.

List the plug-in in your pepys deployment. The boxxy server builds the sink and the reader. The
plug-in folds boxxy's facts into the `boxxy_work` tables and answers two queries: what an item cost
to land, and how long it spent in each step.

## Install

Install the package and the pepys kit it plugs into from
[npm](https://www.npmjs.com/package/@boxxy/pepys) with Bun:

```bash
bun add @boxxy/pepys @pepys/kit zod
```

`@pepys/kit` and `zod` are peer dependencies, so the plug-in uses the deployment's own copy. The
package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { createPepysReader } from '@boxxy/pepys/reader';
import { createPepysFactSink } from '@boxxy/pepys/sink';

const sink = createPepysFactSink({ url: ingestUrl, secret, timeoutMs: 10_000 });
const reader = createPepysReader({ client, environment, timeoutMs: 10_000 });
```

## Features

- `@boxxy/pepys`: the plug-in parts, `boxxySource`, `boxxyWorkConsumer` and `buildBoxxyPlugin`, and
  the query types.
- `@boxxy/pepys/sink`: `createPepysFactSink`, the `FactSink` that sends a batch of facts to pepys
  ingest.
- `@boxxy/pepys/reader`: `createPepysReader`, the `PepysReader` that runs the two queries.

## Documentation

For the outbox, the fact catalog, the `boxxy_work` package and the two queries, read
[Facts and pepys in v1](../../docs/architecture/interfaces/facts-and-pepys.md).
