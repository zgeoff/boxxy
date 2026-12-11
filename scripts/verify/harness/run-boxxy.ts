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
