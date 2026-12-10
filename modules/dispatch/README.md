**dispatch** claims the next wanted run that a pool holds and every limit has a seat for, and stores
each item's evaluation with the pool and sort key of each run it wants.

```ts
import { claimNext } from '@boxxy/dispatch';

const claimed = await claimNext({ store, policy: { limits, pools }, now: Date.now() });
```

Read [dispatch](../../docs/architecture/dispatch.md) for how the claim walks the pools, and when a
run's sort key is computed.
