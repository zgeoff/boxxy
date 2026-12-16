import type { Spawn } from '@boxxy/worker-agent-sdk/server';

// Starts a real subprocess for a test that runs git, with its input closed and its output piped.
export function startSpawn(...[argv, options]: Parameters<Spawn>): ReturnType<Spawn> {
  return Bun.spawn([...argv], {
    cwd: options.cwd,
    env: { ...options.env },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    ...(options.detached === undefined ? {} : { detached: options.detached }),
  });
}
