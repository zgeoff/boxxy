**evaluator-subprocess** runs each boxxy version's evaluator in a child process on Bun, and kills
one that passes its time limit.

```ts
import { createSubprocessHost } from '@boxxy/evaluator-subprocess';
import { systemClock } from '@zgeoff/std';

const host = createSubprocessHost({ clock: systemClock });
```

Read [the evaluator](../../docs/architecture/versions.md#the-evaluator) for what an evaluator gets,
and [time limits](../../docs/architecture/versions.md#time-limits) for when the host kills one.
