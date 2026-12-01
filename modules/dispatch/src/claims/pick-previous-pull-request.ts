import type { AttemptRow, PullRequestRow } from '@boxxy/model';
import { buildPhase } from '@boxxy/model';

// The pull request that a retry continues from: the one the failed attempt linked, or, when it
// linked none, the one the latest build that linked any linked. A row stays with the build that
// linked it first, so a build that pushed to an earlier build's pull request owns no row. Pure.
export function pickPreviousPullRequest(
  attempt: AttemptRow,
  attempts: readonly AttemptRow[],
  pullRequests: readonly PullRequestRow[],
): PullRequestRow | null {
  const own = findLinkedBy(attempt, pullRequests);

  if (own !== null) {
    return own;
  }

  const builds = attempts.filter((build) => build.phase === buildPhase);

  return builds.reduce<PullRequestRow | null>(
    (latest, build) => findLinkedBy(build, pullRequests) ?? latest,
    null,
  );
}

function findLinkedBy(
  attempt: AttemptRow,
  pullRequests: readonly PullRequestRow[],
): PullRequestRow | null {
  return pullRequests.findLast((pullRequest) => pullRequest.attempt === attempt.id) ?? null;
}
