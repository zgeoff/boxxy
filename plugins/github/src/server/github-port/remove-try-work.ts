import type { TryWork } from '../types.ts';
import type { GithubClient } from './create-github-client.ts';
import { GithubError } from './github-error.ts';
import { githubSchemas } from './github-schemas.ts';
import { toBranchPath } from './to-branch-path.ts';

// Deletes the branch, then closes the pull request. The delete goes first, so a failed delete
// leaves the pull request open, and the next list finds the work again. A second call for the same
// work changes nothing.
export async function removeTryWork(client: GithubClient, work: TryWork): Promise<void> {
  const branchPath = `/repos/${work.ref.repo}/git/refs/heads/${toBranchPath(work.branch)}`;

  const deleted = await client.writeJson('DELETE', branchPath);

  if (!isGone(deleted.status, deleted.body)) {
    throw new GithubError(
      `GitHub answered ${deleted.status} to DELETE ${branchPath}`,
      deleted.status,
    );
  }

  const pullPath = `/repos/${work.ref.repo}/pulls/${work.ref.number}`;

  const closed = await client.writeJson('PATCH', pullPath, { state: 'closed' });

  if (closed.status !== 200) {
    throw new GithubError(`GitHub answered ${closed.status} to PATCH ${pullPath}`, closed.status);
  }
}

// GitHub answers 422 with this message to the delete of a branch that is already gone, and 422
// with other messages to a delete it refuses, such as one of a protected branch.
const goneMessage = 'Reference does not exist';

function isGone(status: number, body: unknown): boolean {
  if (status === 204 || status === 404) {
    return true;
  }

  const refusal = githubSchemas.refusal.safeParse(body);

  return status === 422 && refusal.success && refusal.data.message === goneMessage;
}
