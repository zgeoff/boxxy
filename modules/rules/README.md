<div align="center">
  <h1>@boxxy/rules</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/rules"><img src="https://img.shields.io/npm/v/@boxxy/rules" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/overview.md">Documentation</a>
  </p>
</div>

**rules** loads and checks your boxxy rules checkout, and gives it a version.

`loadRules` checks a rules checkout's `rules.yaml` against the concepts and the phase kinds boxxy
compiles in, and builds the plug-in registry. [`example/`](./example/) holds the v1 rules file and
its prompts.

The package does no I/O: read the checkout yourself, and pass in its commit hash and its files'
bytes.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/rules) with Bun:

```bash
bun add @boxxy/rules
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { conceptPins, concepts } from '@boxxy/planning';
import { loadRules } from '@boxxy/rules';

const result = loadRules({ checkout, concepts, pins: conceptPins, phases, workers, spawn, waits });
// { kind: 'rejected', rejections } when the checkout fails a check
```

## Features

- `loadRules`, which returns the loaded rules, or every rejection with its file, its path in the
  file and its reason ([the pipeline](../../docs/architecture/work/pipeline.md#phases-and-edges)).
- The rules version: one content hash over the commit, the files the caller passed in, each concept
  pin and each phase kind ([the rules version](../../docs/design/boxxy/rules.md#the-rules-version)).

## Documentation

Read the [rules design](../../docs/design/boxxy/rules.md) for why rules live in git, and
`@boxxy/model` for the shape of the loaded rules.
