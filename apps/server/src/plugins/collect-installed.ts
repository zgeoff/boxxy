import type { Installed } from '@boxxy/engine';
import type { ServerPlugin } from '../types.ts';

// The names of the workers, functions, processes and reporters the plug-ins host, and of the events
// they feed, which a version's check reads. A process counts only in a plug-in that hosts `proc`, the worker that runs it.
export function collectInstalled(plugins: readonly ServerPlugin[]): Installed {
  return {
    workers: plugins.flatMap((plugin) => Object.keys(plugin.hosts)),
    functions: plugins.flatMap((plugin) => Object.keys(plugin.functions)),
    processes: plugins.flatMap((plugin) =>
      Object.hasOwn(plugin.hosts, 'proc') ? Object.keys(plugin.processes ?? {}) : [],
    ),
    reporters: plugins.flatMap((plugin) => Object.keys(plugin.reporters ?? {})),
    events: plugins.flatMap((plugin) => Object.keys(plugin.feeds ?? {})),
  };
}
