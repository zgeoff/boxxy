import { cliPath, ownerToken } from './constants.ts';

export interface CommandResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

// runs argv as a process, as wringer's exec does for a registry's command
export type Exec = (argv: readonly string[]) => Promise<CommandResult>;

// Runs the real `boxxy` CLI as a process with the words given, as the owner of the local server at
// the URL, in the working tree given, or else in the current folder.
export function runBoxxy(
  exec: Exec,
  url: string,
  words: readonly string[],
  workingTree?: string,
): Promise<CommandResult> {
  return exec([
    'env',
    `BOXXY_URL=${url}`,
    `BOXXY_TOKEN=${ownerToken}`,
    process.execPath,
    ...(workingTree === undefined ? [] : ['--cwd', workingTree]),
    cliPath,
    ...words,
  ]);
}

// Runs `boxxy item watch --awaiting` as the owner for the time given, then presses Ctrl-C, as a
// person ends the watch, and returns what the CLI printed. The signal kills a CLI that outlives it.
export async function runBoxxyWatch(
  url: string,
  forMs: number,
  signal: AbortSignal,
): Promise<CommandResult> {
  signal.throwIfAborted();

  const command = Bun.spawn([process.execPath, cliPath, 'item', 'watch', '--awaiting'], {
    env: { ...process.env, BOXXY_URL: url, BOXXY_TOKEN: ownerToken },
    stdout: 'pipe',
    stderr: 'pipe',
    signal,
  });

  const interrupt = setTimeout(() => {
    command.kill('SIGINT');
  }, forMs);

  const [exitCode, stdout, stderr] = await Promise.all([
    command.exited,
    new Response(command.stdout).text(),
    new Response(command.stderr).text(),
  ]).finally(() => {
    clearTimeout(interrupt);
  });

  signal.throwIfAborted();

  return { exitCode, stdout, stderr };
}

// The signal kills the process, and then the call throws its reason. Bun.spawn throws a bare
// AbortError on a signal that has already ended, so the call checks the signal first.
export async function spawnCommand(
  argv: readonly string[],
  signal?: AbortSignal,
): Promise<CommandResult> {
  signal?.throwIfAborted();

  const command = Bun.spawn([...argv], {
    stdout: 'pipe',
    stderr: 'pipe',
    ...(signal === undefined ? {} : { signal }),
  });

  const [exitCode, stdout, stderr] = await Promise.all([
    command.exited,
    new Response(command.stdout).text(),
    new Response(command.stderr).text(),
  ]);

  signal?.throwIfAborted();

  return { exitCode, stdout, stderr };
}
