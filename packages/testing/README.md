<div align="center">
  <h1>@boxxy/testing</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/testing"><img src="https://img.shields.io/npm/v/@boxxy/testing" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/flow-tests.md">Documentation</a>
  </p>
</div>

**@boxxy/testing** tests a boxxy deployment's flows in its own repo, with no server. Build an item's
history from fixtures, or load one pulled from a real item, and run the engine's own `evaluate` over
it.

## Install

Install the package as a dev dependency from [npm](https://www.npmjs.com/package/@boxxy/testing)
with Bun, at the version of the deployment's other `@boxxy/*` packages:

```bash
bun add --dev @boxxy/testing
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { expect, test } from 'bun:test';
import { buildHistory, evaluate } from '@boxxy/testing';
import { poemFlow } from '../src/flows.ts';

test('a review that asks for changes sends its notes to a second write', async () => {
  const history = buildHistory(poemFlow)
    .done('write', 'write/1', 'drafted', { text: 'Rain falls.' })
    .done('review', 'review/1', 'changes-requested', { notes: ['Add a second line.'] });

  const evaluation = await evaluate({
    flow: poemFlow,
    item: { key: 'poem-1', type: 'poem', title: 'A poem', body: '', fields: { topic: 'rain' } },
    history,
  });

  expect(evaluation.intents).toMatchObject([{ kind: 'start', key: 'write/2' }]);
});
```

## Features

- `buildHistory` starts a history of an item on a flow. Each call adds an entry: `done`, `failed`,
  `cancelled`, `going`, `filedItemEnded`, `message`, `retry` and `close`.
- `loadHistory` reads an item and its history from a JSON file in the shape that the API's
  `history.pull` procedure returns.
- `evaluate` runs the engine's `evaluate` over a history and returns the evaluation.
