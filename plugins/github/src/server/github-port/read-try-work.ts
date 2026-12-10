import type { TryWork } from '../types.ts';
import { githubLimits } from './constants.ts';
import type { GithubClient } from './create-github-client.ts';
import { githubSchemas } from './github-schemas.ts';

// The repo's open pull requests labelled `try` from its own branches under `try/<try id>/`. A
// pull request from a fork is never a try's work, because a try pushes to the repo itself.
export async function readTryWork(
  client: GithubClient,
  repo: string,
  tryID: string,
): Promise<TryWork[]> {
  const pullRequests = await client.readPages(
    `/repos/${repo}/pulls?state=open`,
    githubLimits.maxPullRequestPages,
    githubSchemas.pullRequestPage,
  );

  const prefix = `try/${tryID}/`;

  return pullRequests
    .filter(
      (pullRequest) =>
        pullRequest.head.repo?.id === pullRequest.base.repo.id &&
        pullRequest.head.ref.startsWith(prefix) &&
        pullRequest.labels.some((label) => label.name === 'try'),
    )
    .map((pullRequest) => ({
      ref: { repo, number: pullRequest.number },
      branch: pullRequest.head.ref,
    }));
}
