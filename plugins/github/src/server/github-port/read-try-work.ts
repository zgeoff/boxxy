import type { TryWork } from '../types.ts';
import { githubLimits } from './constants.ts';
import type { GithubClient } from './create-github-client.ts';
import { githubSchemas } from './github-schemas.ts';

// The repo's open pull requests labelled `try` from branches under `try/<try id>/`.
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
        pullRequest.head.ref.startsWith(prefix) &&
        pullRequest.labels.some((label) => label.name === 'try'),
    )
    .map((pullRequest) => ({
      ref: { repo, number: pullRequest.number },
      branch: pullRequest.head.ref,
    }));
}
