import { gitTimeoutMinutes } from './constants.ts';
import { killProcessGroup } from './kill-process-group.ts';
import type { GitAccess } from './types.ts';

// Runs git in the folder and returns its trimmed stdout, or throws with its stderr. Git itself waits
// for ever on a remote that keeps the connection open and sends nothing, so a git past the time limit
// is killed. It gets its own process group, because the helper it starts for a remote outlives it.
export async function runGit(
  git: Pick<GitAccess, 'env' | 'spawn' | 'clock'>,
  folder: string,
  args: readonly string[],
): Promise<string> {
  const child = git.spawn(['git', ...args], { cwd: folder, env: git.env, detached: true });
  let isLate = false;

  const cancel = git.clock.schedule(() => {
    isLate = true;

    killProcessGroup(child.pid);
  }, gitTimeoutMinutes * 60_000);

  try {
    const [stdout, stderr, code] = await Promise.all([
      child.stdout.text(),
      child.stderr.text(),
      child.exited,
    ]);

    if (isLate) {
      throw new Error(`git ${args.join(' ')} took more than ${gitTimeoutMinutes} minutes`);
    }

    if (code !== 0) {
      throw new Error(`git ${args.join(' ')} failed: ${stderr.trim()}`);
    }

    return stdout.trim();
  } finally {
    cancel();
  }
}
