<div align="center">
  <h1>@boxxy/versions</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/versions"><img src="https://img.shields.io/npm/v/@boxxy/versions" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/versions** checks and loads deployments, then evaluates flows and parses values.

## Install

Use Bun 1.3 or newer.

```bash
bun add @boxxy/versions
```

## Usage

```ts
import { createVersions } from '@boxxy/versions';

const versions = createVersions({
  bundler,
  host,
  installed,
  judges: plugins,
  acceptsDrafts: false,
});
const put = await versions.put({ commit: '4be1c0de', files });
```

## Features

- **[Admission](../../docs/architecture/deployment/versions.md#admission-and-live-contracts)**.
  Check versions and make accepted commit submissions live.
- **[Evaluation](../../docs/architecture/deployment/evaluator-isolation.md#deployment-code)**.
  Evaluate flows and parse values with the version’s evaluator.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
