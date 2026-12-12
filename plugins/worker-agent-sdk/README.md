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

Run agent steps in Claude Code through the Claude Agent SDK. Each session for a repo gets its own
Git worktree.

## Install

Use Bun to install the package from [npm](https://www.npmjs.com/package/@boxxy/worker-agent-sdk) in
both the deployment and the server install. Match the version of the other `@boxxy/*` packages in
each.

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

In the server install, set the worker's work folder and each agent's environment and tools.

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

In the deployment's plug-in settings, set the repo and commit to copy skills from with
`{ 'worker-agent-sdk': { skills: { source: 'acme/skills', ref: '<commit>' } } }`.

## Features

- The worker gives each agent process only the environment variables you set for that agent.
- The server refuses a recipe that requests tools outside the agent's list. If you set `steps`
  for an agent or add the step to `requireListed`, list the step in the agent's `steps`.
- The worker resumes a session if it finds the session record and original folder for the same
  repo. Otherwise the worker starts a new session. The worker reports available usage per attempt
  and model.
- When a session stops at the account's usage limit, the worker reports `usage-limit`, so dispatch
  returns the attempt.
