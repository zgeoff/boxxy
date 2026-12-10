import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { probeFolder } from './probe-folder.ts';
import { runGit } from './run-git.ts';
import type { GitAccess } from './types.ts';

// Brings the repo's bare clone under `root/mirrors` up to date, cloning it the first time. Call it
// inside the repo's turn. A `--mirror` clone would make each worktree's push mirror every ref.
export async function resolveMirror(git: GitAccess, repo: string): Promise<string> {
  const mirror = join(git.root, 'mirrors', `${repo}.git`);

  const cloned = await probeFolder(mirror);

  if (!cloned) {
    await mkdir(dirname(mirror), { recursive: true });

    await runGit(dirname(mirror), git.env, [
      'clone',
      '--quiet',
      '--bare',
      git.toRemoteURL(repo),
      mirror,
    ]);

    await runGit(mirror, git.env, [
      'config',
      'remote.origin.fetch',
      '+refs/heads/*:refs/remotes/origin/*',
    ]);
  }

  await runGit(mirror, git.env, ['fetch', '--quiet', '--prune', 'origin']);
  await runGit(mirror, git.env, ['remote', 'set-head', 'origin', '--auto']);

  return mirror;
}
