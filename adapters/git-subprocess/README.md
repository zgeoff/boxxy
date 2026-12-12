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

Use Bun to install the package from [npm](https://www.npmjs.com/package/@boxxy/git-subprocess).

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

- Use `createGitRunner(env)` to get a function that runs `git` with the given arguments. You can
  specify a working directory. The function returns the exit code and combines stdout and stderr
  into one string. The runner strips repository overrides from `env` and disables Git's terminal
  password prompts.
- Use `createGitReader()` to get a function that runs `git` with the given arguments. The function
  returns the exit code, stdout as bytes and stderr as text. If Git is missing, `readGit` returns
  exit code 127 and puts the reason in `stderr`.
- Both functions return nonzero exit codes. `runGit` rejects on any spawn error. `readGit`
  rejects on spawn errors except when Git is missing.

## Documentation

See the [workspace layout](../../docs/decisions/0016-layout.md#decision) for where the adapter belongs.
