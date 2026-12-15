import type { GitAccess } from './types.ts';

// Runs git in the folder and returns its trimmed stdout, or throws with its stderr.
export async function runGit(
  git: Pick<GitAccess, 'env' | 'spawn'>,
  folder: string,
  args: readonly string[],
): Promise<string> {
  const child = git.spawn(['git', ...args], { cwd: folder, env: git.env });

  const [stdout, stderr, code] = await Promise.all([
    child.stdout.text(),
    child.stderr.text(),
    child.exited,
  ]);

  if (code !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${stderr.trim()}`);
  }

  return stdout.trim();
}
