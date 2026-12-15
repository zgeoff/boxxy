import { query } from '@anthropic-ai/claude-agent-sdk';
import type { JudgedRecipe, Plugin } from '@boxxy/kit';
import type { FunctionBody } from '@boxxy/kit/server';
import type { WorkerPort } from '@boxxy/model';
import { systemClock } from '@zgeoff/std';
import { agentSession } from '../agent-session.ts';
import { startSpawn } from '../index.ts';
import { workerAgentSdkPlugin } from '../worker-agent-sdk-plugin.ts';
import { createAgentSessionHost } from './create-agent-session-host.ts';
import { pickRecipeRefusal } from './pick-recipe-refusal.ts';
import type { HostDependencies, WorkerAgentSdkConfig } from './types.ts';

// The shape the server takes from a plug-in's server entry.
export interface WorkerAgentSdkPlugin {
  readonly plugin: Plugin;
  readonly hosts: Readonly<Record<string, WorkerPort>>;
  readonly functions: Readonly<Record<string, FunctionBody>>;
  readonly refuseRecipe: (recipe: JudgedRecipe) => string | null;
}

// Git runs in the server's own environment, with its credentials, and clones from GitHub unless a
// test passes another remote.
export function workerAgentSdk(
  config: WorkerAgentSdkConfig,
  dependencies: Partial<HostDependencies> = {},
): WorkerAgentSdkPlugin {
  return {
    plugin: workerAgentSdkPlugin,
    hosts: {
      [agentSession.name]: createAgentSessionHost(config, {
        runQuery: dependencies.runQuery ?? query,
        clock: dependencies.clock ?? systemClock,
        spawn: dependencies.spawn ?? startSpawn,
        gitEnv: dependencies.gitEnv ?? process.env,
        toRemoteURL: dependencies.toRemoteURL ?? ((repo) => `https://github.com/${repo}.git`),
      }),
    },
    functions: {},
    refuseRecipe: (recipe) => pickRecipeRefusal(config, recipe),
  };
}
