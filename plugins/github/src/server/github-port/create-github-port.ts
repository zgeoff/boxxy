import type { GithubPort } from '../types.ts';
import { buildAppJWT } from './build-app-jwt.ts';
import { createGithubClient } from './create-github-client.ts';
import type { GithubClient } from './create-github-client.ts';
import { GithubError } from './github-error.ts';
import { readInstallationToken } from './read-installation-token.ts';
import { readPullRequest } from './read-pull-request.ts';
import { readTryBranches } from './read-try-branches.ts';
import { readTryWork } from './read-try-work.ts';
import { removeBranch } from './remove-branch.ts';
import { removeTryWork } from './remove-try-work.ts';
import { writeMerge } from './write-merge.ts';

export interface GithubPortOptions {
  readonly app: { readonly id: number; readonly privateKey: string };

  // the repos whose pull requests and branches of a try the port lists
  readonly repos: readonly string[];
  readonly fetch: typeof globalThis.fetch;
  readonly nowMs: () => number;
}

// The port on GitHub's REST API, as the App. Each call mints the token of the App's installation
// on its repo, so the port holds no token between calls.
export function createGithubPort(options: GithubPortOptions): GithubPort {
  const openRepo = async (repo: string): Promise<GithubClient | null> => {
    const jwt = buildAppJWT({
      appID: options.app.id,
      privateKey: options.app.privateKey,
      nowMs: options.nowMs(),
    });

    const token = await readInstallationToken(options.fetch, jwt, repo);

    return token === null ? null : createGithubClient({ fetch: options.fetch, token });
  };

  const openInstalledRepo = async (repo: string): Promise<GithubClient> => {
    const client = await openRepo(repo);

    if (client === null) {
      throw new GithubError(`the GitHub App is not installed on the repo ${repo}`, 404);
    }

    return client;
  };

  return {
    readPullRequest: async (ref, heads, checks) => {
      const client = await openRepo(ref.repo);

      return client === null
        ? { kind: 'unreadable', reason: `the GitHub App is not installed on the repo ${ref.repo}` }
        : readPullRequest(client, ref, heads, checks);
    },
    merge: async (request) => {
      const client = await openInstalledRepo(request.ref.repo);

      return writeMerge(client, request);
    },
    listTryWork: async (tryID) => {
      const found = await Promise.all(
        options.repos.map(async (repo) => {
          const client = await openRepo(repo);

          return client === null ? [] : readTryWork(client, repo, tryID);
        }),
      );

      return found.flat();
    },
    closeTryWork: async (work) => {
      const client = await openInstalledRepo(work.ref.repo);

      await removeTryWork(client, work);
    },
    listTryBranches: async (tryID) => {
      const found = await Promise.all(
        options.repos.map(async (repo) => {
          const client = await openRepo(repo);

          return client === null ? [] : readTryBranches(client, repo, tryID);
        }),
      );

      return found.flat();
    },
    removeTryBranch: async (branch) => {
      const client = await openInstalledRepo(branch.repo);

      await removeBranch(client, branch.repo, branch.branch);
    },
  };
}
