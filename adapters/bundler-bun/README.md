<div align="center">
  <h1>@boxxy/bundler-bun</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/bundler-bun"><img src="https://img.shields.io/npm/v/@boxxy/bundler-bun" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/deployment/evaluator-isolation.md#deployment-code">Documentation</a>
  </p>
</div>

Bundle a boxxy deployment's source files into one module with Bun.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/bundler-bun) with Bun, at the
version of the deployment's other `@boxxy/*` packages:

```bash
bun add @boxxy/bundler-bun
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { createBunBundler } from '@boxxy/bundler-bun';

const bundler = createBunBundler({ plugins: new Map([['@boxxy/github', githubDeclarationEntry]]) });
const bundled = await bundler.bundle(files);
```

## Features

- The bundle holds the deployment's own files and each plug-in's declaration entry. The kit and zod
  stay imports.
- The bundler refuses every other import, with one message for each.
- The same files give the same bytes in any folder.

Read [evaluator isolation](../../docs/architecture/deployment/evaluator-isolation.md#deployment-code) for what a
deployment may import.
