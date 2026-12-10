import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { probeFolder } from './probe-folder.ts';
import { runGit } from './run-git.ts';
import type { GitAccess } from './types.ts';

// Brings the repo's mirror under `root/mirrors` up to date with its remote, cloning it the first
// time, and returns its folder. Call it inside the repo's turn: two fetches into one mirror fight
// over its ref locks.
export async function resolveMirror(git: GitAccess, repo: string): Promise<string> {
  const mirror = join(git.root, 'mirrors', `${repo}.git`);

  const cloned = await probeFolder(mirror);

  if (cloned) {
    await runGit(mirror, git.env, ['fetch', '--quiet', '--prune', 'origin']);

    return mirror;
  }

  await mkdir(dirname(mirror), { recursive: true });

  await runGit(dirname(mirror), git.env, [
    'clone',
    '--quiet',
    '--mirror',
    git.toRemoteURL(repo),
    mirror,
  ]);

  return mirror;
}
