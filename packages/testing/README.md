<div align="center">
  <h1>@boxxy/testing</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/testing"><img src="https://img.shields.io/npm/v/@boxxy/testing" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/testing** tests a boxxy deployment's flows in its own repo, with no server. Build an item's
history from fixtures, or load one pulled from a real item, and run the engine's own `evaluate` over
it.

## Install

Use Bun 1.3 or newer.

```bash
bun add --dev @boxxy/testing
```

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

- **[Test history](../../docs/architecture/work/flow-replay.md):** Build or load a history and replay its
  flow.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
