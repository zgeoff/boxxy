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

**dispatch** claims the next eligible wanted run for which every matching limit has a free seat. It
runs each claimed attempt through its worker until the attempt settles or returns. It stores each
item's evaluation with the pool and sort key for each wanted run.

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
