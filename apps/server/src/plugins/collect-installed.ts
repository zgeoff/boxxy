import type { Installed } from '@boxxy/engine';
import type { ServerPlugin } from '../types.ts';

// The names of the workers, functions and reporters the plug-ins host, which a version's check
// reads. The server hosts no process yet.
export function collectInstalled(plugins: readonly ServerPlugin[]): Installed {
  return {
    workers: plugins.flatMap((plugin) => Object.keys(plugin.hosts)),
    functions: plugins.flatMap((plugin) => Object.keys(plugin.functions)),
    processes: [],
    reporters: plugins.flatMap((plugin) => Object.keys(plugin.reporters ?? {})),
  };
}
