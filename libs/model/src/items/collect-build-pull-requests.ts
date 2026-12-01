import type { AttemptRow, PullRequestRow } from '../types.ts';
import { buildPhase } from './constants.ts';

// The pull requests linked to any build attempt, whatever its state. A row stays with the build that
// linked it first, and a retry pushes to the same pull request, so the row of a failed build can
// hold the pull request that the merge step merged.
export function collectBuildPullRequests(
  attempts: readonly AttemptRow[],
  pullRequests: readonly PullRequestRow[],
): PullRequestRow[] {
  const builds = new Set(
    attempts.filter((attempt) => attempt.phase === buildPhase).map((attempt) => attempt.id),
  );

  return pullRequests.filter((pullRequest) => builds.has(pullRequest.attempt));
}
