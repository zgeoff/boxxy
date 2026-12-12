<div align="center">
  <h1>@boxxy/store-sqlite</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/store-sqlite"><img src="https://img.shields.io/npm/v/@boxxy/store-sqlite" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/store-sqlite** stores boxxy's evaluations, wanted runs, attempts, seats, item histories and
pool back-offs in one SQLite file.

## Install

Use Bun 1.3 or newer.

```bash
bun add @boxxy/store-sqlite
```

## Usage

```ts
import { createSQLiteStore, openStoreDatabase } from '@boxxy/store-sqlite';

const store = createSQLiteStore(await openStoreDatabase('/var/lib/boxxy/store.db'));
```

## Features

- **[Work store](../../docs/architecture/overview.md#stores)**. Keep item history and dispatch state
  in one SQLite file.
- **[Claims](../../docs/architecture/work/scheduling.md#seats)**. Reserve seats and record the
  attempt in one transaction.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
