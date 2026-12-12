<div align="center">
  <h1>@boxxy/worker-agent-sdk</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/worker-agent-sdk"><img src="https://img.shields.io/npm/v/@boxxy/worker-agent-sdk" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/work/attempts.md#agent-sessions">Documentation</a>
  </p>
</div>

Run a flow's agent steps as Claude Code sessions, each in a git worktree of its own, through the
Claude Agent SDK.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/worker-agent-sdk) with Bun, in
the deployment and in the server install, at the version of their other `@boxxy/*` packages:

```bash
bun add @boxxy/worker-agent-sdk
```

The package runs on [Bun](https://bun.sh) 1.3 or newer, with git on the server's `PATH`.

## Usage

Bind the `agentSession` worker to a step in the deployment's recipe.

```ts
import { defineRecipe } from '@boxxy/kit';
import { agentSession } from '@boxxy/worker-agent-sdk';
import { draft, draftOptions } from './draft.ts';

export const draftV1 = defineRecipe(draft, { ...draftOptions, worker: agentSession });
```

Give the server install the folder the worker keeps its work in, and each agent's environment and
tools:

```ts
import { workerAgentSdk } from '@boxxy/worker-agent-sdk/server';

const plugin = workerAgentSdk({
  root: '/var/lib/boxxy/work',
  agents: {
    builder: {
      env: { HOME: '/var/lib/boxxy/agents/builder', ANTHROPIC_API_KEY: anthropicKey },
      tools: ['Read', 'Edit', 'Write', 'Bash'],
    },
  },
});
```

Set the repo that holds the skills, and the commit to copy them from, in the deployment's settings
for the plug-in: `{ 'worker-agent-sdk': { skills: { source: 'acme/skills', ref: '<commit>' } } }`.

## Features

- Each agent's process gets the environment its entry names, and nothing of the server's.
- The server refuses a recipe that requests tools outside the agent's list. If you set `steps`
  for an agent or add the step to `requireListed`, list the step in the agent's `steps`.
- A continued run resumes its session, and reports only its own usage, by model.
- A session stopped at the account's usage limit reads `usage-limit`, so dispatch returns the
  attempt.
