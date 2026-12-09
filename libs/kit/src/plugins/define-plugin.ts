import type { Plugin } from '../types.ts';

export function definePlugin<P extends Plugin>(plugin: P): P {
  return plugin;
}
