import type { GitReader } from './types.ts';

// the exit code a shell gives when it finds no command to run
const commandNotFound = 127;

// Runs `git` in the calling process's environment and waits for it. The bytes it prints to stdout
// come back unchanged, because a file's blob is not text. When the machine has no `git`, it answers with
// exit code 127 and says so in `stderr`, as a shell would. Any other failure to start git throws.
export function createGitReader(command = 'git'): GitReader {
  return async (args) => {
    let child: Bun.Subprocess<'ignore', 'pipe', 'pipe'>;

    try {
      child = Bun.spawn([command, ...args], {
        stdout: 'pipe',
        stderr: 'pipe',
        stdin: 'ignore',
      });
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') {
        throw error;
      }

      return { exitCode: commandNotFound, stdout: new Uint8Array(), stderr: error.message };
    }

    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).bytes(),
      new Response(child.stderr).text(),
      child.exited,
    ]);

    return { exitCode, stdout, stderr };
  };
}
