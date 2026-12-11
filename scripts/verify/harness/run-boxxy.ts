import { cliPath, ownerToken } from './constants.ts';

export interface CommandResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

// runs argv as a process, as wringer's exec does for a registry's command
export type Exec = (argv: readonly string[]) => Promise<CommandResult>;

// Runs the real `boxxy` CLI as a process with the words given, as the owner of the local server at
// the URL.
export function runBoxxy(
  exec: Exec,
  url: string,
  words: readonly string[],
): Promise<CommandResult> {
  return exec([
    'env',
    `BOXXY_URL=${url}`,
    `BOXXY_TOKEN=${ownerToken}`,
    process.execPath,
    cliPath,
    ...words,
  ]);
}

export async function spawnCommand(argv: readonly string[]): Promise<CommandResult> {
  const command = Bun.spawn([...argv], { stdout: 'pipe', stderr: 'pipe' });

  const [exitCode, stdout, stderr] = await Promise.all([
    command.exited,
    new Response(command.stdout).text(),
    new Response(command.stderr).text(),
  ]);

  return { exitCode, stdout, stderr };
}
