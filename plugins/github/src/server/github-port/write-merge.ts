import type { MergeAnswer, MergeRequest } from '../types.ts';
import type { GithubClient } from './create-github-client.ts';
import { GithubError } from './github-error.ts';
import { githubSchemas } from './github-schemas.ts';

// One merge call at the head, never retried here: the merge job sends a lost call again at the
// same head. GitHub answers 409 when the head moved and 405 when the pull request can't merge.
export async function writeMerge(
  client: GithubClient,
  request: MergeRequest,
): Promise<MergeAnswer> {
  const path = `/repos/${request.ref.repo}/pulls/${request.ref.number}/merge`;

  const answer = await client.writeJson('PUT', path, {
    sha: request.head,
    merge_method: request.method,
    commit_title: request.title,
  });

  if (answer.status === 409) {
    return { kind: 'head-moved' };
  }

  if (answer.status === 405) {
    const refusal = githubSchemas.refusal.safeParse(answer.body);

    return { kind: 'not-mergeable', reason: refusal.success ? refusal.data.message : '' };
  }

  const merged = githubSchemas.merged.safeParse(answer.body);

  if (answer.status !== 200 || !merged.success) {
    throw new GithubError(`GitHub answered ${answer.status} to PUT ${path}`, answer.status);
  }

  return { kind: 'merged', commit: merged.data.sha };
}
