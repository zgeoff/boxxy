<div align="center">
  <h1>@boxxy/engine</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/engine"><img src="https://img.shields.io/npm/v/@boxxy/engine" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/work/flow-replay.md">Documentation</a>
  </p>
</div>

Replay a boxxy flow against an item's history, and get the runs the item wants, its verdict and the
keys the flow read.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/engine) with Bun, at the version
of the deployment's other `@boxxy/*` packages:

```bash
bun add @boxxy/engine
```

The package runs on [Bun](https://bun.sh) 1.3 or newer. To test a deployment's flows over history
fixtures, install `@boxxy/testing`, which runs this package's `evaluate`.

## Usage

```ts
import { evaluate } from '@boxxy/engine';

const evaluation = await evaluate({
  flow,
  itemType,
  item,
  history,
  going: [],
  returned: {},
  drain: () => new Promise((resolve) => setImmediate(resolve)),
});
```

## Features

- `evaluate` replays a flow over an item's history, and returns the runs the item wants, its verdict
  and the keys the flow read.
- `route` parses an item's fields with its item type's schema, and picks the flow that runs the
  item.
