import type { GithubClient } from './create-github-client.ts';
import { GithubError } from './github-error.ts';
import { githubSchemas } from './github-schemas.ts';
import { toBranchPath } from './to-branch-path.ts';

// Deletes the branch. A branch already gone counts as deleted, so a second call changes nothing.
export async function removeBranch(
  client: GithubClient,
  repo: string,
  branch: string,
): Promise<void> {
  const branchPath = `/repos/${repo}/git/refs/heads/${toBranchPath(branch)}`;

  const deleted = await client.writeJson('DELETE', branchPath);

  if (!isGone(deleted.status, deleted.body)) {
    throw new GithubError(
      `GitHub answered ${deleted.status} to DELETE ${branchPath}`,
      deleted.status,
    );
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
