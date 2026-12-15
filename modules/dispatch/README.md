<div align="center">
  <h1>@boxxy/dispatch</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/dispatch"><img src="https://img.shields.io/npm/v/@boxxy/dispatch" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/dispatch** claims the next eligible wanted run that has a free seat in every matching
limit. It calls the worker for each claimed attempt until the attempt settles or returns. It stores
each item's evaluation with the pool and sort key for each wanted run.

## Install

Use Bun 1.3 or newer.

```bash
bun add @boxxy/dispatch
```

## Usage

```ts
import { claimNext } from '@boxxy/dispatch';

const claimed = await claimNext({
  store,
  policy: { limits, pools },
  now: Date.now(),
  readWorkerPlugin,
});
```

## Features

- **[Claims](../../docs/architecture/work/scheduling.md#seats):** Claim a run when every matching
  limit has room.
- **[Attempts](../../docs/architecture/work/attempts.md):** Dispatch calls the worker for each
  claimed attempt.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
