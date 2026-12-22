<div align="center">
  <h1>@boxxy/spawn-subprocess</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/spawn-subprocess"><img src="https://img.shields.io/npm/v/@boxxy/spawn-subprocess" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/spawn-subprocess** starts a subprocess for boxxy, with its input closed and its output
piped.

## Install

Use Bun 1.5 or newer.

```bash
bun add @boxxy/spawn-subprocess
```

## Usage

```ts
import { startSpawn } from '@boxxy/spawn-subprocess';

const child = startSpawn(['git', 'status', '--short'], { cwd: '.', env: process.env });

console.log(await child.stdout.text());
```

Pass `startSpawn` from the server's entry file to each plug-in that runs commands, such as
`workerProcess` and `workerAgentSdk`. The plug-ins never spawn a process themselves, so you can pass
them a fake in a test.

## Features

- **Piped output:** Read the child's stdout and stderr as streams.
- **Own process group:** Pass `detached: true` so one kill ends every process the command started.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
