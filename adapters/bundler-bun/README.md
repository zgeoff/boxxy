**bundler-bun** bundles a boxxy deployment's source files into one module with Bun.

```ts
import { createBunBundler } from '@boxxy/bundler-bun';

const bundler = createBunBundler({ plugins: new Map([['@boxxy/github', githubDeclarationEntry]]) });
const bundled = await bundler.bundle(files);
```

Read [versions and the evaluator](../../docs/architecture/versions.md#the-bundle) for what a
deployment may import.
