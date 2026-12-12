<div align="center">
  <h1>@boxxy/dispatch</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/dispatch"><img src="https://img.shields.io/npm/v/@boxxy/dispatch" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**dispatch** claims the next wanted run that a pool holds and every limit has a seat for, runs each
claimed attempt through its worker until it settles or returns, and stores each item's evaluation
with the pool and sort key of each run it wants.

```ts
import { claimNext } from '@boxxy/dispatch';

const claimed = await claimNext({
  store,
  policy: { limits, pools },
  now: Date.now(),
  readWorkerPlugin,
});
```

Read [scheduling](../../docs/architecture/work/scheduling.md) for pool order and sort keys,
and [attempts](../../docs/architecture/work/attempts.md) for what happens from claim to settlement.
