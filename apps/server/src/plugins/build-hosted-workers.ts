import type { WorkerPort } from '@boxxy/model';
import type { ServerPlugin } from '../types.ts';

export interface HostedWorker {
  readonly port: WorkerPort;

  // the name of the plug-in that declares the worker, or the function the `fn` worker runs
  readonly plugin: string;
}

export interface HostedWorkers {
  // `runs`: the function or process the recipe runs; null for any other worker. Null for a worker
  // no plug-in hosts.
  readonly findWorker: (worker: string, runs: string | null) => HostedWorker | null;
}

// Every worker the plug-ins host, and the `fn` worker, which runs each function in the server's
// process. Only a recipe that runs a function goes through the `fn` worker: a plug-in may name an
// ordinary worker `fn` too.
export function buildHostedWorkers(
  plugins: readonly ServerPlugin[],
  functionWorker: WorkerPort,
): HostedWorkers {
  return {
    findWorker: (worker, runs) => {
      const isFunction = worker === 'fn' && runs !== null;

      const plugin = isFunction
        ? plugins.find((candidate) => Object.hasOwn(candidate.functions, runs))
        : plugins.find((candidate) => Object.hasOwn(candidate.hosts, worker));

      const port = isFunction ? functionWorker : plugin?.hosts[worker];

      return plugin === undefined || port === undefined
        ? null
        : { port, plugin: plugin.plugin.name };
    },
  };
}
