<div align="center">
  <h1>@boxxy/github</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/github"><img src="https://img.shields.io/npm/v/@boxxy/github" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/github-plugin.md">Documentation</a>
  </p>
</div>

Merge a pull request from a boxxy flow, only at the heads the flow approved and only once every
required check is green there.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/github) with Bun, in the server
install and in the deployment, at the version of the other `@boxxy/*` packages:

```bash
bun add @boxxy/github
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

In the deployment, run the `merge` step through the `merge-job` function:

```ts
import { merge, mergeJob } from '@boxxy/github';
import { defineRecipe, fn } from '@boxxy/kit';

export const mergeV1 = defineRecipe(merge, {
  name: 'merge-v1',
  worker: fn(mergeJob),
  settings: { method: 'squash' },
  attempts: 1,
});
```

In the server install, give the plug-in the GitHub App's id and private key, the repos it may merge
in, and `fetch`:

```ts
import { github } from '@boxxy/github/server';
import { startServer } from '@boxxy/server';

const server = await startServer({
  ...parts,
  plugins: [
    github({
      app: { id: 1234, privateKey: config.githubAppKey },
      repos: ['acme/widgets'],
      fetch,
    }),
  ],
});
```

## Features

- The merge job merges only when the pull request's head equals every head in `heads`, and every
  check in `checks` and every check the base branch requires is green at that head.
- It answers `stale`, `repair`, `stalled`, `closed` or `refused` in place of a merge, with the head,
  the checks or GitHub's reason.
- It answers `blocked` on a try, and for a repo outside `repos`, before any call to GitHub.
- It reports the pull request it read in `touched`, by GitHub's own id.
