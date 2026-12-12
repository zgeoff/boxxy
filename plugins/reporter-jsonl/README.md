<div align="center">
  <h1>@boxxy/reporter-jsonl</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/reporter-jsonl"><img src="https://img.shields.io/npm/v/@boxxy/reporter-jsonl" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

Receive a flow's reports in a file: each delivery becomes one line of a JSON-lines file.

## Install

Use Bun 1.3 or newer.

```bash
bun add @boxxy/reporter-jsonl
```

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

- **[Reports](../../docs/architecture/records/facts-and-delivery.md#reporter-deliveries)**. Append
  each report as JSON Lines and acknowledge it after flushing.

## Configuration

Choose an output file in an existing folder. See
[the reporter options](./src/server/reporter-jsonl.ts).

## Documentation

Read the [boxxy documentation](../../docs/README.md).
