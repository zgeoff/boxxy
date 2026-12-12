<div align="center">
  <h1>@boxxy/git-subprocess</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/git-subprocess"><img src="https://img.shields.io/npm/v/@boxxy/git-subprocess" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/design/boxxy/README.md">Documentation</a>
  </p>
</div>

**git-subprocess** runs `git` as a subprocess for boxxy.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/git-subprocess) with Bun:

```bash
bun add @boxxy/git-subprocess
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { createGitReader, createGitRunner } from '@boxxy/git-subprocess';

const runGit = createGitRunner(process.env);
const readGit = createGitReader();
```

## Features

- `createGitRunner(env)` returns a function that runs `git` with the arguments in an optional
  folder, and gives the exit code with stdout and stderr as one text. Git gets `env` without the
  variables that point it at another repository, and never waits for a password.
- `createGitReader()` returns a function that runs `git` with the arguments, and gives the exit code
  with the bytes git printed to stdout and the text it printed to stderr. When the machine has no
  `git`, it gives exit code 127 and the reason in `stderr`.
- Neither function throws on a non-zero exit code. `runGit` rejects on any spawn error. `readGit`
  rejects on spawn errors except when Git is missing.

## Documentation

For where the adapter sits in the workspace, see the
[layout](../../docs/decisions/0016-layout.md#decision).
