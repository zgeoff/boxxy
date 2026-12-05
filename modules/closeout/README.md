<div align="center">
  <h1>@boxxy/closeout</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/closeout"><img src="https://img.shields.io/npm/v/@boxxy/closeout" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/overview.md">Documentation</a>
  </p>
</div>

**closeout** defines boxxy's phases, from triage to live: what each gives its attempt, and how it
checks the close-out.

It holds six phase kinds, triage, design, build, verify, merge and live, and the builder of the
review phase kind, which the server builds from its review gate. Each one gives the input of an
attempt, checks the close-out sent at the end of it, and settles the attempt from that close-out.
The merge phase kind runs on a job worker, and its drive decides each read of the job.

The package does no I/O: the caller passes in the item, its attempts, the attempt's evidence rows
and what a close-out may name.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/closeout) with Bun:

```bash
bun add @boxxy/closeout
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { createReviewPhase, phaseKinds } from '@boxxy/closeout';

const phases = [...phaseKinds, createReviewPhase(reviewGate)];
```

## Features

- `triage`, `design`, `build`, `verify`, `merge` and `live`, and `phaseKinds`, which lists these six
  for the rules loader. Each parser returns the stored close-out, or every problem that the first
  failing step found. `merge` drives each read with `decideMerge` from `@boxxy/train`, and a
  `merged` settle asks for the `record-merge` effect.
- `createReviewPhase`, which builds the review phase kind on the review gate's `buildCommand`. The
  server adds it to the six from `phaseKinds`.
- `countUnrelatedLines`, the changed lines of a later review in files that had no open finding.
- `closeOutLimits`, the byte limit of a close-out, and `measureJsonBytes`, which measures a value as
  stored.
- `dedupeOpenItems`, which matches each open item the agent reports to an open item of the same
  repo, kind and title.

## Documentation

Read [close-outs](../../docs/architecture/work/close-outs.md) for what each phase kind checks and
settles. The shapes live in `@boxxy/model`.
