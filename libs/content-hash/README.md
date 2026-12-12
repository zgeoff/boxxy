<div align="center">
  <h1>@boxxy/content-hash</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/content-hash"><img src="https://img.shields.io/npm/v/@boxxy/content-hash" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/design/boxxy/README.md">Documentation</a>
  </p>
</div>

**content-hash** computes stable SHA-256 hashes of JSON values and folders of files for boxxy.

boxxy hashes recipes and deployment versions. You get the same hash for a value regardless of how
you order its object keys.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/content-hash) with Bun.

```bash
bun add @boxxy/content-hash
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { contentHash, hashTree } from '@boxxy/content-hash';

const same =
  contentHash({ title: 'Ship it', meta: { size: 3 } }) ===
  contentHash({ meta: { size: 3 }, title: 'Ship it' }); // true

hashTree([{ path: 'a.md', bytes: new TextEncoder().encode('x'), executable: false }]);
```

## Features

- Use `formatCanonicalJson` to write a JSON value in the canonical form of
  [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785).
- Use `contentHash` to get the hex SHA-256 hash of a value's canonical JSON as a branded `ContentHash`.
- Use `hashBytes` to get the hex SHA-256 hash of a file's bytes.
- Use `hashTree` to hash a folder's files. You get the same content hash in any traversal order.
