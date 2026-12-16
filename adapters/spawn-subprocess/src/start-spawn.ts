export interface SpawnOptions {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;

  // true to start the process in its own process group
  readonly detached?: boolean;
}

// Starts a subprocess with its input closed and its output piped.
export function startSpawn(
  argv: readonly string[],
  options: SpawnOptions,
): Bun.Subprocess<'ignore', 'pipe', 'pipe'> {
  return Bun.spawn([...argv], {
    cwd: options.cwd,
    env: { ...options.env },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    ...(options.detached === undefined ? {} : { detached: options.detached }),
  });
}
