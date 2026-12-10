import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { probeFolder } from './probe-folder.ts';
import { runGit } from './run-git.ts';
import type { GitAccess } from './types.ts';

// Brings the repo's bare mirror under `root/mirrors` up to date, making it the first time. Call it
// inside the repo's turn. A `--mirror` clone makes each worktree's push mirror every ref, and a
// `--bare` clone keeps local branches that no fetch moves.
export async function resolveMirror(git: GitAccess, repo: string): Promise<string> {
  const mirror = join(git.root, 'mirrors', `${repo}.git`);

  const made = await probeFolder(mirror);

  if (!made) {
    await mkdir(mirror, { recursive: true });
    await runGit(mirror, git.env, ['init', '--quiet', '--bare']);
    await runGit(mirror, git.env, ['remote', 'add', 'origin', git.toRemoteURL(repo)]);
  }

  await runGit(mirror, git.env, ['fetch', '--quiet', '--prune', 'origin']);
  await runGit(mirror, git.env, ['remote', 'set-head', 'origin', '--auto']);

  return mirror;
}
