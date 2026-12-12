<div align="center">
  <h1>@boxxy/bundler-bun</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/bundler-bun"><img src="https://img.shields.io/npm/v/@boxxy/bundler-bun" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/bundler-bun** bundles a deployment’s source files into one module with Bun.

## Install

Use Bun 1.3 or newer.

```bash
bun add @boxxy/bundler-bun
```

## Usage

```ts
import { createBunBundler } from '@boxxy/bundler-bun';

const bundler = createBunBundler({ plugins: new Map([['@boxxy/github', githubDeclarationEntry]]) });
const bundled = await bundler.bundle(files);
```

## Features

- **[Deployment imports](../../docs/architecture/deployment/evaluator-isolation.md#deployment-code):**
  Bundle deployment files and plug-in declarations while keeping the kit and zod as imports.
- **[Stable output](../../docs/architecture/deployment/versions.md#build-and-version-hashes):**
  The bundler returns the same bytes for the same files in any folder.

## Configuration

Map each allowed plug-in to its declaration file in the
[bundler options](./src/create-bun-bundler.ts).

## Documentation

Read the [boxxy documentation](../../docs/README.md).
