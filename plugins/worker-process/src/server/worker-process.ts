import type { Plugin } from '@boxxy/kit';
import type { FunctionBody, ProcessBody } from '@boxxy/kit/server';
import type { WorkerPort } from '@boxxy/model';
import { startSpawn } from '@boxxy/worker-agent-sdk';
import { systemClock } from '@zgeoff/std';
import { workerProcessPlugin } from '../worker-process-plugin.ts';
import { createProcessHost } from './create-process-host.ts';
import type { ProcessHostDependencies, WorkerProcessConfig } from './types.ts';

// The shape the server takes from a plug-in's server entry.
export interface WorkerProcessPlugin {
  readonly plugin: Plugin;
  readonly hosts: Readonly<Record<string, WorkerPort>>;
  readonly functions: Readonly<Record<string, FunctionBody>>;
  readonly processes: Readonly<Record<string, ProcessBody>>;
}

// Git runs in the server's own environment, with its credentials, and clones from GitHub unless a
// test passes another remote.
export function workerProcess(
  config: WorkerProcessConfig,
  dependencies: Partial<ProcessHostDependencies> = {},
): WorkerProcessPlugin {
  const processes = new Map(config.processes.map((body) => [body.process.name, body]));

  if (processes.size < config.processes.length) {
    const names = config.processes.map((body) => body.process.name);
    const repeated = names.filter((name, index) => names.indexOf(name) !== index);

    throw new Error(`the processes list two bodies for the process ${repeated.join(', ')}`);
  }

  return {
    plugin: workerProcessPlugin,
    hosts: {
      proc: createProcessHost(
        { root: config.root, processes },
        {
          clock: dependencies.clock ?? systemClock,
          spawn: dependencies.spawn ?? startSpawn,
          gitEnv: dependencies.gitEnv ?? process.env,
          toRemoteURL: dependencies.toRemoteURL ?? ((repo) => `https://github.com/${repo}.git`),
        },
      ),
    },
    functions: {},
    processes: Object.fromEntries(processes),
  };
}
