import type { WorkerPort } from '@boxxy/model';
import type { ServerPlugin } from '../types.ts';

export interface HostedWorker {
  readonly port: WorkerPort;

  // the name of the plug-in that declares the worker, or the function the `fn` worker runs
  readonly plugin: string;
}

export interface HostedWorkers {
  // `runs`: the function a recipe on `fn` names; null for any other worker. Null for a worker no
  // plug-in hosts.
  readonly findWorker: (worker: string, runs: string | null) => HostedWorker | null;
}

// Every worker the plug-ins host, and the `fn` worker, which runs each function in the server's
// process.
export function buildHostedWorkers(
  plugins: readonly ServerPlugin[],
  functionWorker: WorkerPort,
): HostedWorkers {
  return {
    findWorker: (worker, runs) => {
      const plugin =
        worker === 'fn'
          ? plugins.find((candidate) => runs !== null && Object.hasOwn(candidate.functions, runs))
          : plugins.find((candidate) => Object.hasOwn(candidate.hosts, worker));

      const port = worker === 'fn' ? functionWorker : plugin?.hosts[worker];

      return plugin === undefined || port === undefined
        ? null
        : { port, plugin: plugin.plugin.name };
    },
  };
}
