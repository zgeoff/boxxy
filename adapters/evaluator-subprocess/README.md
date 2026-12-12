**evaluator-subprocess** runs each boxxy version's evaluator in a child process on Bun, and kills
one that passes its time limit.

```ts
import { createSubprocessHost } from '@boxxy/evaluator-subprocess';
import { systemClock } from '@zgeoff/std';

const host = createSubprocessHost({ clock: systemClock });
```

Read [deployment code](../../docs/architecture/deployment/evaluator-isolation.md#deployment-code) for what an evaluator gets,
and [evaluator failures](../../docs/architecture/deployment/evaluator-isolation.md#evaluator-failures) for when the host kills one.
