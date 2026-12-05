import { buildGitEnv } from './build-git-env.ts';
import type { GitRunner } from './types.ts';

// Runs `git` and waits for it. Output and errors come back as one text. The git it starts works
// only in the folder it is given, and never waits for a password.
export function createGitRunner(env: Readonly<Record<string, string | undefined>>): GitRunner {
  return async (args, folder) => {
    const child = Bun.spawn(['git', ...args], {
      ...(folder === undefined ? {} : { cwd: folder }),
      env: buildGitEnv(env),
      stdout: 'pipe',
      stderr: 'pipe',
      stdin: 'ignore',
    });

    const [output, errors, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);

    return { exitCode, output: `${output}${errors}` };
  };
}
