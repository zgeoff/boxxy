import { query } from '@anthropic-ai/claude-agent-sdk';
import type { JudgedRecipe, Plugin } from '@boxxy/kit';
import type { FunctionBody } from '@boxxy/kit/server';
import type { WorkerPort } from '@boxxy/model';
import { agentSession } from '../agent-session.ts';
import { workerAgentSdkPlugin } from '../worker-agent-sdk-plugin.ts';
import { createAgentSessionHost } from './create-agent-session-host.ts';
import { pickRecipeRefusal } from './pick-recipe-refusal.ts';
import type { WorkerAgentSdkConfig, WorkerAgentSdkDependencies } from './types.ts';

// The shape the server takes from a plug-in's server entry.
export interface WorkerAgentSdkPlugin {
  readonly plugin: Plugin;
  readonly hosts: Readonly<Record<string, WorkerPort>>;
  readonly functions: Readonly<Record<string, FunctionBody>>;
  readonly refuseRecipe: (recipe: JudgedRecipe) => string | null;
}

// The server install passes the clock, the subprocess starter and the environment git runs in, which
// holds the server's own git credentials. Git clones from GitHub unless a test passes another
// remote.
export function workerAgentSdk(
  config: WorkerAgentSdkConfig,
  dependencies: WorkerAgentSdkDependencies,
): WorkerAgentSdkPlugin {
  return {
    plugin: workerAgentSdkPlugin,
    hosts: {
      [agentSession.name]: createAgentSessionHost(config, {
        runQuery: dependencies.runQuery ?? query,
        clock: dependencies.clock,
        spawn: dependencies.spawn,
        gitEnv: dependencies.gitEnv,
        toRemoteURL: dependencies.toRemoteURL ?? ((repo) => `https://github.com/${repo}.git`),
      }),
    },
    functions: {},
    refuseRecipe: (recipe) => pickRecipeRefusal(config, recipe),
  };
}
