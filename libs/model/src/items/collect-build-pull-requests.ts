import type { AttemptRow, PullRequestRow } from '../types.ts';
import { buildPhase } from './constants.ts';

// The pull requests linked to the item's succeeded builds, or, when no succeeded build linked one,
// those linked to any build. A row stays with the build that linked it first, and a retry pushes to
// the same pull request, so a failed build's row can hold the pull request that merged.
export function collectBuildPullRequests(
  attempts: readonly AttemptRow[],
  pullRequests: readonly PullRequestRow[],
): PullRequestRow[] {
  const builds = attempts.filter((attempt) => attempt.phase === buildPhase);

  const succeeded = collectLinkedTo(
    builds.filter((build) => build.state === 'succeeded'),
    pullRequests,
  );

  return succeeded.length > 0 ? succeeded : collectLinkedTo(builds, pullRequests);
}

function collectLinkedTo(
  attempts: readonly AttemptRow[],
  pullRequests: readonly PullRequestRow[],
): PullRequestRow[] {
  const ids = new Set(attempts.map((attempt) => attempt.id));

  return pullRequests.filter((pullRequest) => ids.has(pullRequest.attempt));
}
