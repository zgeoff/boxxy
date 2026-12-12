<div align="center">
  <h1>@boxxy/versions</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/versions"><img src="https://img.shields.io/npm/v/@boxxy/versions" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/deployment/versions.md">Documentation</a>
  </p>
</div>

Build a boxxy deployment's source files into a version, check it in the version's evaluator, and
evaluate items and parse values there.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/versions) with Bun, at the
version of the deployment's other `@boxxy/*` packages:

```bash
bun add @boxxy/versions
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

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

- `createVersions` keeps each version with its evaluator, and makes a commit's version live when its
  put passes.
- `makeRequestAnswerer` answers an evaluator's check, evaluate and parse requests for one bundle.
- `checkBundle` loads a bundle once and checks it with no live version, as if a server install
  hosted each worker, function, process and reporter that the bundle's own plug-ins declare. It
  returns every fault, and every report and fact binding of the flows as declared.

Read [deployment versions](../../docs/architecture/deployment/versions.md) for hashes and admission checks,
and [evaluator isolation](../../docs/architecture/deployment/evaluator-isolation.md) for how requests run.
