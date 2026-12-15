import type { Spawn, SpawnOptions } from './server/types.ts';

export { agentSession } from './agent-session.ts';
export { workerAgentSdkPlugin } from './worker-agent-sdk-plugin.ts';

// Starts a subprocess on the system, with its input closed and its output piped. This is the
// plug-in's entry, so it is where the global `Bun` is read; the server passes it in as `spawn`
// unless a test passes another.
export function startSpawn(argv: readonly string[], options: SpawnOptions): ReturnType<Spawn> {
  return Bun.spawn([...argv], {
    cwd: options.cwd,
    env: { ...options.env },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    ...(options.detached === undefined ? {} : { detached: options.detached }),
  });
}
