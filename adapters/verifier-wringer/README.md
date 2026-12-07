<div align="center">
  <h1>@boxxy/verifier-wringer</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/verifier-wringer"><img src="https://img.shields.io/npm/v/@boxxy/verifier-wringer" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/overview.md">Documentation</a>
  </p>
</div>

**verifier-wringer** tells boxxy whether a pull request is verified, from wringer's gate check and
report. It reads the report of a wringer release that has a gate, any release before 0.6.0.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/verifier-wringer) with Bun:

```bash
bun add @boxxy/verifier-wringer
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { createWringerVerifier } from '@boxxy/verifier-wringer';

const verifier = createWringerVerifier({ forge, gateCheck: 'verify / gate' });
const verdict = await verifier.readAt(pullRequest, head);
```

## Features

- `createWringerVerifier({ forge, gateCheck })` returns a `Verifier`. Pass it your app's forge and
  the name of the gate check, such as `verify / gate`.
- `readAt(pullRequest, head)` reads the latest run of the gate check at `head`, then the report in
  the body:
  - A passed gate with a report reads `verified`, with one `verified` feature for each claim.
  - A passed gate with no report reads `verified` with no features: its verify step skipped.
  - A failed gate reads `incomplete` with no features.
  - A report that does not parse reads `incomplete` with no features and a `note` that holds the
    parser's refusal. A report of version 1, from before `bun verify publish` wrote version 2, reads
    the same, with a note to run `bun verify publish` again.
- A head with no gate check run, or one still running, cancelled or skipped, reads `not-covered`.
  The adapter then never reads the body. A commit status with the gate's name never counts.
- The adapter does no I/O of its own. It reads the forge, and parses the data comment itself.

## Documentation

To see how the verdict reaches the merge, read
[The verifier](../../docs/design/boxxy/review-and-merge.md#the-verifier).
