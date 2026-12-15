import type { Plugin } from '@boxxy/kit';
import type { FunctionBody, ProcessBody } from '@boxxy/kit/server';
import type { WorkerPort } from '@boxxy/model';
import { workerProcessPlugin } from '../worker-process-plugin.ts';
import { createProcessHost } from './create-process-host.ts';
import type { WorkerProcessConfig, WorkerProcessDependencies } from './types.ts';

// The shape the server takes from a plug-in's server entry.
export interface WorkerProcessPlugin {
  readonly plugin: Plugin;
  readonly hosts: Readonly<Record<string, WorkerPort>>;
  readonly functions: Readonly<Record<string, FunctionBody>>;
  readonly processes: Readonly<Record<string, ProcessBody>>;
}

// The server install passes the clock, the subprocess starter and the environment git runs in, which
// holds the server's own git credentials. Git clones from GitHub unless a test passes another
// remote.
export function workerProcess(
  config: WorkerProcessConfig,
  dependencies: WorkerProcessDependencies,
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
          clock: dependencies.clock,
          spawn: dependencies.spawn,
          gitEnv: dependencies.gitEnv,
          toRemoteURL: dependencies.toRemoteURL ?? ((repo) => `https://github.com/${repo}.git`),
        },
      ),
    },
    functions: {},
    processes: Object.fromEntries(processes),
  };
}
