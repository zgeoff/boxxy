import type { MergeAnswer, MergeRequest } from '../types.ts';
import type { GithubClient } from './create-github-client.ts';
import { GithubError } from './github-error.ts';
import { githubSchemas } from './github-schemas.ts';

const refusedStatuses = new Set([403, 405]);

// One merge call at the head, never sent again: when its answer is lost, the attempt fails, and a
// retry finds the pull request merged. GitHub answers 409 when the head moved, 405 when the pull request can't merge, and 403
// when the App may not merge it.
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

  if (refusedStatuses.has(answer.status)) {
    const refusal = githubSchemas.refusal.safeParse(answer.body);

    return {
      kind: 'not-mergeable',
      reason: refusal.success
        ? refusal.data.message
        : `GitHub answered ${answer.status} to PUT ${path}`,
    };
  }

  const merged = githubSchemas.merged.safeParse(answer.body);

  if (answer.status !== 200 || !merged.success) {
    throw new GithubError(`GitHub answered ${answer.status} to PUT ${path}`, answer.status);
  }

  return { kind: 'merged', commit: merged.data.sha };
}
