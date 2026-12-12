<div align="center">
  <h1>@boxxy/reporter-jsonl</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/reporter-jsonl"><img src="https://img.shields.io/npm/v/@boxxy/reporter-jsonl" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/records/facts-and-delivery.md">Documentation</a>
  </p>
</div>

Receive a flow's reports in a file: each delivery becomes one line of a JSON-lines file.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/reporter-jsonl) with Bun, in the
deployment and in the server install, at the version of their other `@boxxy/*` packages:

```bash
bun add @boxxy/reporter-jsonl
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

Bind a flow's reports to the `jsonl-file` reporter in the deployment:

```ts
import { jsonlFile } from '@boxxy/reporter-jsonl';

const reporters = { landed: { via: jsonlFile, settings: {} } };
```

Give the server install the file's path:

```ts
import { reporterJsonl } from '@boxxy/reporter-jsonl/server';
import { startServer } from '@boxxy/server';

const server = await startServer({
  ...parts,
  plugins: [reporterJsonl({ path: '/var/lib/boxxy/reports.jsonl' })],
});
```

## Features

- The reporter `jsonl-file` takes no settings, and appends each delivery as one JSON line.
- It answers `delivered` only after the line is flushed to disk, and `retry` when the write fails.
- It creates no folder: create the folder of `path` before the server starts.

Read [reporter deliveries](../../docs/architecture/records/facts-and-delivery.md#reporter-deliveries) for what reporters receive
and when delivery can repeat.
