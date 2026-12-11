import type { TryBranch } from '../types.ts';
import type { GithubClient } from './create-github-client.ts';
import { GithubError } from './github-error.ts';
import { githubSchemas } from './github-schemas.ts';
import { toBranchPath } from './to-branch-path.ts';

const branchRefPrefix = 'refs/heads/';

// The repo's branches under `try/<try id>/`, whether or not a pull request is open from them, so a
// branch whose pull request a worker never opened is found too.
export async function readTryBranches(
  client: GithubClient,
  repo: string,
  tryID: string,
): Promise<TryBranch[]> {
  const path = `/repos/${repo}/git/matching-refs/heads/${toBranchPath(`try/${tryID}/`)}`;

  const refs = await client.readJson(path, githubSchemas.matchingRefs);

  if (refs === null) {
    throw new GithubError(`GitHub did not find GET ${path}`, 404);
  }

  return refs.map((ref) => ({ repo, branch: ref.ref.slice(branchRefPrefix.length) }));
}
