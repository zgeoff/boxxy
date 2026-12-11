import type { TryBranch } from '../types.ts';
import type { GithubClient } from './create-github-client.ts';
import { GithubError } from './github-error.ts';
import { githubSchemas } from './github-schemas.ts';
import { toBranchPath } from './to-branch-path.ts';

const branchRefPrefix = 'refs/heads/';

// The repo's branches under `try/<try id>/`, whether or not a pull request is open from them, so a
// branch whose pull request a worker never opened is found too. A repo with no commits has no
// branches.
export async function readTryBranches(
  client: GithubClient,
  repo: string,
  tryID: string,
): Promise<TryBranch[]> {
  const path = `/repos/${repo}/git/matching-refs/heads/${toBranchPath(`try/${tryID}/`)}`;

  const refs = await client
    .readJson(path, githubSchemas.matchingRefs)
    .catch((error: unknown) => readEmptyRepo(error));

  if (refs === null) {
    throw new GithubError(`GitHub did not find GET ${path}`, 404);
  }

  return refs.map((ref) => ({ repo, branch: ref.ref.slice(branchRefPrefix.length) }));
}

// GitHub answers 409 to a refs read on a repo with no commits.
const emptyRepoStatus = 409;

function readEmptyRepo(error: unknown): [] {
  if (error instanceof GithubError && error.status === emptyRepoStatus) {
    return [];
  }

  throw error;
}
