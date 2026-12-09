<div align="center">
  <h1>@boxxy/planning</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/planning"><img src="https://img.shields.io/npm/v/@boxxy/planning" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/design/boxxy/README.md">Documentation</a>
  </p>
</div>

**planning** decides which open items boxxy starts or wakes next, from the store and your rules.

`buildFrame` runs the plug-ins of the loaded rules over a snapshot of the open items, and `decide`
picks the wakes, then the item phases that start while each limit that counts a pick has a free
seat.

The package does no I/O: the caller passes in the snapshot, the loaded rules and the time.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/planning) with Bun:

```bash
bun add @boxxy/planning
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { buildFrame, decide } from '@boxxy/planning';

const frame = buildFrame({ snapshot, rules, now });
const decision = decide({ frame, pools: rules.pools, snapshot, backoff });
```

## Features

- `buildFrame`, which returns the candidates, their holds, lifts, signal values and filter-field
  values, and each plug-in fault.
- `decide`, which puts each wake first, then picks pool by pool while each limit that counts a pick
  has a free seat. It returns the reason for each item and wake it passes over. It reads the pools
  and their order from the frame as data, so its code never names a concept.
- `concepts`, the `pool`, `defer` and `expedite` concepts.
- `conceptPins`, each concept's pin, which the build generates from the concept's source.
