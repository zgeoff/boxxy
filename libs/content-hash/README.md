<div align="center">
  <h1>@boxxy/content-hash</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/content-hash"><img src="https://img.shields.io/npm/v/@boxxy/content-hash" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/content-hash** computes stable SHA-256 hashes of JSON values and folders of files for
boxxy.

boxxy hashes recipes and deployment versions. You get the same hash for a value regardless of how
you order its object keys.

## Install

Use Bun 1.3 or newer.

```bash
bun add @boxxy/content-hash
```

## Usage

```ts
import { contentHash, formatCanonicalJson, hashBytes, hashTree } from '@boxxy/content-hash';

const value = { title: 'Ship it', size: 3 };
const bytes = new TextEncoder().encode('hello');

formatCanonicalJson(value);
contentHash(value);
hashBytes(bytes);
hashTree([{ path: 'a.md', bytes, executable: false }]);
```

## Features

- **[JSON hashes](../../docs/architecture/deployment/versions.md#build-and-version-hashes):**
  The same JSON value has the same hash in any object key order.
- **File hashes:** Hash file bytes or hash a tree in any traversal order.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
