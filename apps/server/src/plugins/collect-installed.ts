import type { Installed } from '@boxxy/engine';
import type { ServerPlugin } from '../types.ts';

// The names of the workers, functions, processes and reporters the plug-ins host, which a version's
// check reads.
export function collectInstalled(plugins: readonly ServerPlugin[]): Installed {
  return {
    workers: plugins.flatMap((plugin) => Object.keys(plugin.hosts)),
    functions: plugins.flatMap((plugin) => Object.keys(plugin.functions)),
    processes: plugins.flatMap((plugin) => Object.keys(plugin.processes ?? {})),
    reporters: plugins.flatMap((plugin) => Object.keys(plugin.reporters ?? {})),
  };
}
