import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { resolveMirror } from './resolve-mirror.ts';
import { runGit } from './run-git.ts';
import type { GitAccess } from './types.ts';

export interface WorktreeRequest {
  readonly folder: string;
  readonly repo: string | null;

  // the commit to start at; null takes the head of the remote's default branch after a fetch
  readonly startCommit: string | null;
}

// Makes the attempt's folder, a worktree of the repo's mirror detached at the start commit, and
// returns that commit. A run with no repo gets an empty folder and no commit.
export async function createWorktree(
  git: GitAccess,
  request: WorktreeRequest,
): Promise<string | null> {
  const repo = request.repo;

  // a start sent again after a restart finds the folder the first one left
  await rm(request.folder, { recursive: true, force: true });

  if (repo === null) {
    await mkdir(request.folder, { recursive: true });

    return null;
  }

  return git.withRepoTurn(repo, async () => {
    const mirror = await resolveMirror(git, repo);
    const head = await runGit(mirror, git.env, ['rev-parse', 'refs/remotes/origin/HEAD']);

    const startCommit = request.startCommit ?? head;

    await runGit(mirror, git.env, ['worktree', 'prune']);

    // git runs in the mirror, so a relative folder would land under the mirror
    await runGit(mirror, git.env, [
      'worktree',
      'add',
      '--quiet',
      '--detach',
      path.resolve(request.folder),
      startCommit,
    ]);

    return startCommit;
  });
}
