<div align="center">
  <h1>@boxxy/model</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/model"><img src="https://img.shields.io/npm/v/@boxxy/model" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/overview.md">Documentation</a>
  </p>
</div>

**model** holds the types, schemas and pure functions every boxxy package shares.

Every boxxy package that reads or writes a store row, a fact or a port imports its types from here.
The package does no I/O: it takes the time as an argument, and it holds only types, zod schemas and
pure functions.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/model) with Bun:

```bash
bun add @boxxy/model
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { brandSchemas } from '@boxxy/model';

const repo = brandSchemas.repoName.parse('acme/lamps');
const worker = brandSchemas.workerKindName.parse('atc.session');
```

## Features

- The branded ids and names, with a zod schema for each in `brandSchemas`.
- The store rows, the port interfaces, the plug-in interfaces and the loaded rules.
- The fact catalog `WorkFacts`, with a zod schema for each fact type's payload in `workFactSchemas`
  ([v1 facts](../../docs/architecture/interfaces/facts-and-pepys.md)).
- The four close-outs of the v1 phases, each with its schema, and `closeOutSchema` for any of them.
- The output schemas of the two pepys reports, `costToLandSchema` and `stageTimeSchema`.
- `definePhase`, which returns a phase kind with its close-out type hidden, so the rules loader can
  hold every phase kind in one list. It keeps no registry of its own.
- `buildItemViews`, which derives each item's position and state from its rows and the rules, with
  `findPosition` and `deriveItemState`.
- `pickSeatTake` and `collectSeatSync`, which give a store's seat take and seat sync.
- `liveLevers`, which drops the levers a later undo lever cancels and those past their expiry.
- `signalKey`, which builds a signal's key from its name and the content hash of its parameters.
- `defineSignal`, `defineGate` and `defineAdmission`, which each return a plug-in with its parameter
  type hidden, as `definePhase` does.

## Documentation

Read what each type is for in the [boxxy design docs](../../docs/design/boxxy/README.md), and its
shape in the [interface sketches](../../docs/design/boxxy/sketches/README.md).
