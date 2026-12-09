**engine** replays a boxxy flow against an item's history, and gives the runs the item wants, its
verdict and the keys the flow read.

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

Read [the engine](../../docs/architecture/engine.md) for how a replay binds keys, keeps results and
picks a verdict.
