import type { GitReader } from './types.ts';

// Runs `git` in the server's own environment and waits for it. The bytes it prints to stdout come
// back unchanged, because a file's blob is not text; what it prints to stderr is dropped.
export function createGitReader(): GitReader {
  return async (args) => {
    const child = Bun.spawn(['git', ...args], {
      stdout: 'pipe',
      stderr: 'ignore',
      stdin: 'ignore',
    });

    const [stdout, exitCode] = await Promise.all([
      new Response(child.stdout).bytes(),
      child.exited,
    ]);

    return { exitCode, stdout };
  };
}
