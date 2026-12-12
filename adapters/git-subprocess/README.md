<div align="center">
  <h1>@boxxy/git-subprocess</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/git-subprocess"><img src="https://img.shields.io/npm/v/@boxxy/git-subprocess" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/git-subprocess** runs `git` as a subprocess for boxxy.

## Install

Use Bun 1.3 or newer and Git.

```bash
bun add @boxxy/git-subprocess
```

## Usage

```ts
import { createGitReader, createGitRunner } from '@boxxy/git-subprocess';

const runGit = createGitRunner(process.env);
const readGit = createGitReader();

await runGit(['status', '--short'], '.');
await readGit(['rev-parse', 'HEAD']);
```

## Features

- **Server Git**. Run Git in a chosen folder and read combined output.
- **CLI Git**. Read Git stdout as bytes and stderr as text.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
