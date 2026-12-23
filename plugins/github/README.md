<div align="center">
  <h1>@boxxy/github</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/github"><img src="https://img.shields.io/npm/v/@boxxy/github" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/github** merges pull requests from boxxy flows.

## Install

Use Bun 1.5 or newer. Install the plug-in in the deployment and server.

```bash
bun add @boxxy/github
```

## Usage

```ts
import { merge, mergeJob } from '@boxxy/github';
import { defineRecipe, fn } from '@boxxy/kit';

export const mergeV1 = defineRecipe(merge, {
  name: 'merge-v1',
  worker: fn(mergeJob),
  settings: { method: 'squash' },
  attempts: 1,
  timeoutMinutes: null,
});
```

```ts
import { github } from '@boxxy/github/server';
import { startServer } from '@boxxy/server';
import { systemClock } from '@zgeoff/std';

const plugin = github({ app: githubApp, repos: ['acme/widgets'], fetch }, { clock: systemClock });
const server = await startServer({ ...parts, plugins: [plugin] });
```

## Features

- **[Merge](../../docs/decisions/0012-link-attempts-by-outcome-and-record.md#decision):** Merge only
  at the approved head with its checks green.
- **[Tries](../../docs/architecture/work/tries.md#cleanup):** Block merges on tries and clean up
  their branches and pull requests.

## Configuration

Set the GitHub App and allowed repos in the [plug-in options](./src/server/github.ts). Give the App
read access to Actions: when several runs report one required check, the merge job needs it to see
which workflow and event started each run.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
