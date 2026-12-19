<div align="center">
  <h1>@boxxy/engine</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/engine"><img src="https://img.shields.io/npm/v/@boxxy/engine" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/engine** routes items and replays flows against recorded history.

## Install

Use Bun 1.3 or newer.

```bash
bun add @boxxy/engine
```

## Usage

```ts
import { evaluate, route } from '@boxxy/engine';

// true for a caller's own new filing, false for a copy or a child filing
const routed = route({ item, itemType, refuseUnknownFields: true });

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

- **[Routing](../../docs/architecture/work/flow-replay.md#the-filed-flow):** Parse item fields and
  pick a flow.
- **[Replay](../../docs/architecture/work/flow-replay.md):** Evaluate a flow to get its intents and
  verdict.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
