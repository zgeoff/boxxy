**dispatch** claims the next wanted run that a pool holds and every limit has a seat for, runs each
claimed attempt through its worker until it settles or returns, and stores each item's evaluation
with the pool and sort key of each run it wants.

```ts
import { claimNext } from '@boxxy/dispatch';

const claimed = await claimNext({ store, policy: { limits, pools }, now: Date.now() });
```

Read [dispatch](../../docs/architecture/dispatch.md) for how the claim walks the pools, when a run's
sort key is computed, and how an attempt moves from its claim to its history entry.
