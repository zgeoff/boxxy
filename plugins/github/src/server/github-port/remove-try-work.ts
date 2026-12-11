import type { TryWork } from '../types.ts';
import type { GithubClient } from './create-github-client.ts';
import { GithubError } from './github-error.ts';
import { removeBranch } from './remove-branch.ts';

// Deletes the branch, then closes the pull request. The delete goes first, so a failed delete
// leaves the pull request open, and the next list finds the work again. A second call for the same
// work changes nothing.
export async function removeTryWork(client: GithubClient, work: TryWork): Promise<void> {
  await removeBranch(client, work.ref.repo, work.branch);

  const pullPath = `/repos/${work.ref.repo}/pulls/${work.ref.number}`;

  const closed = await client.writeJson('PATCH', pullPath, { state: 'closed' });

  if (closed.status !== 200) {
    throw new GithubError(`GitHub answered ${closed.status} to PATCH ${pullPath}`, closed.status);
  }
}
