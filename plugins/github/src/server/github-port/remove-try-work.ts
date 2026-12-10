import type { TryWork } from '../types.ts';
import type { GithubClient } from './create-github-client.ts';
import { GithubError } from './github-error.ts';

// GitHub answers 422 to the delete of a branch that is already gone.
const goneStatuses = new Set([204, 404, 422]);

// Closes the pull request, then deletes its branch. A second call for the same work changes
// nothing.
export async function removeTryWork(client: GithubClient, work: TryWork): Promise<void> {
  const pullPath = `/repos/${work.ref.repo}/pulls/${work.ref.number}`;

  const closed = await client.writeJson('PATCH', pullPath, { state: 'closed' });

  if (closed.status !== 200) {
    throw new GithubError(`GitHub answered ${closed.status} to PATCH ${pullPath}`, closed.status);
  }

  const branchPath = `/repos/${work.ref.repo}/git/refs/heads/${work.branch}`;

  const deleted = await client.writeJson('DELETE', branchPath);

  if (!goneStatuses.has(deleted.status)) {
    throw new GithubError(
      `GitHub answered ${deleted.status} to DELETE ${branchPath}`,
      deleted.status,
    );
  }
}
