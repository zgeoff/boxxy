<div align="center">
  <h1>@boxxy/worker-agent-sdk</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/worker-agent-sdk"><img src="https://img.shields.io/npm/v/@boxxy/worker-agent-sdk" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/worker-agent-sdk** runs agent steps through the Claude Agent SDK.

## Install

Use Bun 1.5 or newer and Git. Install the plug-in in the deployment and server.

```bash
bun add @boxxy/worker-agent-sdk
```

## Usage

```ts
import { defineRecipe } from '@boxxy/kit';
import { agentSession } from '@boxxy/worker-agent-sdk';
import { draft, draftOptions } from './draft.ts';

export const draftV1 = defineRecipe(draft, { ...draftOptions, worker: agentSession });
```

```ts
import { startSpawn } from '@boxxy/spawn-subprocess';
import { workerAgentSdk } from '@boxxy/worker-agent-sdk/server';
import { systemClock } from '@zgeoff/std';

const plugin = workerAgentSdk(
  {
    root: '/var/lib/boxxy/work',
    agents: {
      builder: { env: builderEnvironment, tools: ['Read', 'Edit', 'Write', 'Bash'] },
    },
  },
  { clock: systemClock, spawn: startSpawn, gitEnv: process.env },
);
```

## Features

- **[Environment](../../docs/architecture/work/tries.md#cleanup):** Pass the configured agent
  environment and add `BOXXY_TRY` for tries.
- **[Continuation](../../docs/architecture/work/attempts.md#agent-sessions):** Resume only with the
  prior session ID, record and original folder for the same repo.

## Configuration

Set agents in the [server options](./src/server/types.ts) and pin skills in the
[deployment schema](./src/plugin-settings-schema.ts).

## Documentation

Read the [boxxy documentation](../../docs/README.md).
