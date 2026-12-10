**versions** builds a boxxy deployment's source files into a version, checks it in the version's
evaluator, and evaluates items and parses values there.

```ts
import { createVersions } from '@boxxy/versions';

const versions = createVersions({ bundler, host, installed });
const put = await versions.put({ commit: '4be1c0de', files });
```

Read [versions and the evaluator](../../docs/architecture/versions.md) for what a put refuses, how
the hashes are made, and what an evaluator keeps from one request to the next.
