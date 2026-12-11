import { verify } from 'node:crypto';
import { HttpResponse, http } from 'msw';
import type { RequestHandler } from 'msw';
import { z } from 'zod';

interface FakePullRequest {
  readonly repo: string;
  readonly number: number;
  readonly id: number;
  readonly title: string;
  state: 'open' | 'closed';
  readonly head: string;
  readonly branch: string;

  // the fork that holds the head branch, absent for a branch of the repo itself
  readonly fork?: string;
  readonly base: string;
  readonly labels: readonly string[];

  // null while GitHub works out whether the head merges into the base
  readonly mergeable: boolean | null;
  mergeCommit: string | null;
}

interface FakeCheckRun {
  readonly repo: string;
  readonly head: string;
  readonly id: number;

  // the GitHub App that ran the check, absent for a run GitHub names no App for
  readonly appID?: number;
  readonly name: string;
  readonly status: 'queued' | 'in_progress' | 'completed';
  readonly conclusion: string | null;
}

interface FakeCommitStatus {
  readonly repo: string;
  readonly head: string;
  readonly context: string;
  readonly state: 'error' | 'failure' | 'pending' | 'success';
}

interface FakeBranch {
  readonly repo: string;
  readonly name: string;

  // the checks the rulesets that target the branch require
  readonly ruleChecks: readonly string[];

  // null: the branch has no classic protection of its checks
  readonly classicChecks: readonly string[] | null;
}

export interface FakeGithubState {
  // the App's public key, in PEM; an App call whose JWT it can't verify gets 401
  readonly publicKey: string;

  // the App's installation id on each repo it is installed on
  readonly installations: Readonly<Record<string, number>>;
  readonly pullRequests: FakePullRequest[];
  readonly checkRuns: readonly FakeCheckRun[];
  readonly statuses: readonly FakeCommitStatus[];

  // the repo's branches; the head branch of each pull request from the repo itself exists too
  readonly branches: readonly FakeBranch[];

  // the status of every token mint, 201 for a mint that works
  readonly mintStatus: number;

  // a refusal GitHub gives every merge of a head that matches, such as 405
  readonly mergeRefusal: { readonly status: number; readonly message: string } | null;

  // each branch deleted, as `owner/name:branch`
  readonly deletedBranches: string[];
}

export interface FakeGithub {
  readonly handlers: readonly RequestHandler[];

  // each request, as `METHOD path`, in arrival order
  readonly requests: readonly string[];
}

const api = 'https://api.github.com';
const repos = `${api}/repos/:owner/:name`;
const mergeBody = z.object({ sha: z.string(), merge_method: z.string(), commit_title: z.string() });
const closeBody = z.object({ state: z.literal('closed') });
const notFound = { message: 'Not Found' };
const badCredentials = { message: 'Bad credentials' };

type Params = Readonly<Record<string, string | readonly string[] | undefined>>;

// GitHub's REST API for the calls the port makes, over the state given. A merge, a close and a
// branch delete change the state. A repo call needs the installation token the fake minted for
// that repo, and an App call needs a JWT that the public key verifies.
export function createFakeGithub(state: FakeGithubState): FakeGithub {
  const requests: string[] = [];

  const writeRequest = (request: Request) => {
    const url = new URL(request.url);

    requests.push(`${request.method} ${url.pathname}${url.search}`);
  };

  const isInstalled = (request: Request, repo: string) => {
    const id = state.installations[repo];
    const expected = `Bearer ghs_installation_${String(id)}`;

    return id !== undefined && request.headers.get('authorization') === expected;
  };

  const findPullRequest = (repo: string, params: Params) =>
    state.pullRequests.find(
      (pullRequest) => pullRequest.repo === repo && String(pullRequest.number) === params['number'],
    );

  const findBranch = (repo: string, params: Params) =>
    state.branches.find((branch) => branch.repo === repo && branch.name === params['branch']);

  const handlers = [
    http.get(`${repos}/installation`, (info) => {
      writeRequest(info.request);

      if (!isVerifiedJWT(info.request, state.publicKey)) {
        return HttpResponse.json(badCredentials, { status: 401 });
      }

      const id = state.installations[toRepo(info.params)];

      if (id === undefined) {
        return HttpResponse.json(notFound, { status: 404 });
      }

      return HttpResponse.json({ id });
    }),
    http.post(`${api}/app/installations/:id/access_tokens`, (info) => {
      writeRequest(info.request);

      if (!isVerifiedJWT(info.request, state.publicKey)) {
        return HttpResponse.json(badCredentials, { status: 401 });
      }

      if (state.mintStatus !== 201) {
        return HttpResponse.json({ message: 'Server Error' }, { status: state.mintStatus });
      }

      const token = { token: `ghs_installation_${String(info.params['id'])}` };

      return HttpResponse.json(token, { status: 201 });
    }),
    http.get(`${repos}/pulls/:number`, (info) => {
      writeRequest(info.request);

      const repo = toRepo(info.params);
      const pullRequest = findPullRequest(repo, info.params);

      if (!isInstalled(info.request, repo)) {
        return HttpResponse.json(badCredentials, { status: 401 });
      }

      if (pullRequest === undefined) {
        return HttpResponse.json(notFound, { status: 404 });
      }

      return HttpResponse.json(toPullRequestBody(pullRequest));
    }),
    http.get(`${repos}/pulls`, (info) => {
      writeRequest(info.request);

      const repo = toRepo(info.params);

      const page = new URL(info.request.url).searchParams.get('page');

      if (!isInstalled(info.request, repo)) {
        return HttpResponse.json(badCredentials, { status: 401 });
      }

      const open = state.pullRequests.filter(
        (pullRequest) => pullRequest.repo === repo && pullRequest.state === 'open',
      );

      const listed = page === '1' ? open.map((pullRequest) => toPullRequestBody(pullRequest)) : [];

      return HttpResponse.json(listed);
    }),
    http.put(`${repos}/pulls/:number/merge`, async (info) => {
      writeRequest(info.request);

      const repo = toRepo(info.params);
      const pullRequest = findPullRequest(repo, info.params);

      const json: unknown = await info.request.json();

      const body = mergeBody.parse(json);

      if (!isInstalled(info.request, repo) || pullRequest === undefined) {
        return HttpResponse.json(notFound, { status: 404 });
      }

      if (pullRequest.head !== body.sha) {
        return HttpResponse.json({ message: 'Head branch was modified' }, { status: 409 });
      }

      if (state.mergeRefusal !== null) {
        const refusal = { message: state.mergeRefusal.message };

        return HttpResponse.json(refusal, { status: state.mergeRefusal.status });
      }

      const commit = `${body.merge_method}-of-${body.sha}`;

      pullRequest.state = 'closed';
      pullRequest.mergeCommit = commit;

      return HttpResponse.json({ sha: commit, merged: true });
    }),
    http.patch(`${repos}/pulls/:number`, async (info) => {
      writeRequest(info.request);

      const repo = toRepo(info.params);
      const pullRequest = findPullRequest(repo, info.params);

      const json: unknown = await info.request.json();

      closeBody.parse(json);

      if (!isInstalled(info.request, repo) || pullRequest === undefined) {
        return HttpResponse.json(notFound, { status: 404 });
      }

      pullRequest.state = 'closed';

      return HttpResponse.json(toPullRequestBody(pullRequest));
    }),
    http.delete(`${repos}/git/refs/heads/*`, (info) => {
      writeRequest(info.request);

      const repo = toRepo(info.params);
      const prefix = `/repos/${repo}/git/refs/heads/`;
      const branch = decodeURIComponent(new URL(info.request.url).pathname.slice(prefix.length));
      const key = `${repo}:${branch}`;

      if (!isInstalled(info.request, repo)) {
        return HttpResponse.json(badCredentials, { status: 401 });
      }

      if (state.deletedBranches.includes(key)) {
        return HttpResponse.json({ message: 'Reference does not exist' }, { status: 422 });
      }

      state.deletedBranches.push(key);

      // GitHub closes each open pull request whose head branch it deletes
      for (const pullRequest of state.pullRequests) {
        if (
          pullRequest.repo === repo &&
          pullRequest.fork === undefined &&
          pullRequest.branch === branch
        ) {
          pullRequest.state = 'closed';
        }
      }

      return new HttpResponse(null, { status: 204 });
    }),
    http.get(`${repos}/git/matching-refs/heads/*`, (info) => {
      writeRequest(info.request);

      const repo = toRepo(info.params);
      const path = `/repos/${repo}/git/matching-refs/heads/`;
      const prefix = decodeURIComponent(new URL(info.request.url).pathname.slice(path.length));

      if (!isInstalled(info.request, repo)) {
        return HttpResponse.json(badCredentials, { status: 401 });
      }

      const names = new Set([
        ...state.branches.filter((branch) => branch.repo === repo).map((branch) => branch.name),
        ...state.pullRequests
          .filter((pullRequest) => pullRequest.repo === repo && pullRequest.fork === undefined)
          .map((pullRequest) => pullRequest.branch),
      ]);

      const refs = [...names]
        .filter(
          (name) => name.startsWith(prefix) && !state.deletedBranches.includes(`${repo}:${name}`),
        )
        .map((name) => ({ ref: `refs/heads/${name}` }));

      return HttpResponse.json(refs);
    }),
    http.get(`${repos}/commits/:head/check-runs`, (info) => {
      writeRequest(info.request);

      const runs = state.checkRuns.filter(
        (run) => run.repo === toRepo(info.params) && run.head === info.params['head'],
      );

      return HttpResponse.json({
        total_count: runs.length,
        check_runs: runs.map((run) => ({
          id: run.id,
          app: run.appID === undefined ? null : { id: run.appID },
          name: run.name,
          status: run.status,
          conclusion: run.conclusion,
        })),
      });
    }),
    http.get(`${repos}/commits/:head/status`, (info) => {
      writeRequest(info.request);

      const statuses = state.statuses.filter(
        (status) => status.repo === toRepo(info.params) && status.head === info.params['head'],
      );

      return HttpResponse.json({
        total_count: statuses.length,
        statuses: statuses.map((status) => ({ context: status.context, state: status.state })),
      });
    }),
    http.get(`${repos}/rules/branches/:branch`, (info) => {
      writeRequest(info.request);

      const branch = findBranch(toRepo(info.params), info.params);

      const page = new URL(info.request.url).searchParams.get('page');

      const contexts = page === '1' ? (branch?.ruleChecks ?? []) : [];

      const rule = {
        type: 'required_status_checks',
        parameters: { required_status_checks: contexts.map((context) => ({ context })) },
      };

      const rules = contexts.length === 0 ? [] : [rule];

      return HttpResponse.json(rules);
    }),
    http.get(`${repos}/branches/:branch`, (info) => {
      writeRequest(info.request);

      const branch = findBranch(toRepo(info.params), info.params);

      if (branch === undefined) {
        return HttpResponse.json({ message: 'Branch not found' }, { status: 404 });
      }

      if (branch.classicChecks === null) {
        return HttpResponse.json({});
      }

      const protection = { required_status_checks: { contexts: branch.classicChecks } };

      return HttpResponse.json({ protection });
    }),
  ];

  return { handlers, requests };
}

function isVerifiedJWT(request: Request, publicKey: string): boolean {
  const token = request.headers.get('authorization')?.replace(/^Bearer /u, '') ?? '';
  const [header, payload, signature] = token.split('.');

  if (header === undefined || payload === undefined || signature === undefined) {
    return false;
  }

  const signed = Buffer.from(`${header}.${payload}`);

  return verify('sha256', signed, publicKey, Buffer.from(signature, 'base64url'));
}

function toRepo(params: Params): string {
  return `${String(params['owner'])}/${String(params['name'])}`;
}

function toPullRequestBody(pullRequest: FakePullRequest) {
  return {
    id: pullRequest.id,
    number: pullRequest.number,
    title: pullRequest.title,
    state: pullRequest.state,
    merged_at: pullRequest.mergeCommit === null ? null : '2026-12-10T09:00:00Z',
    merge_commit_sha: pullRequest.mergeCommit,
    mergeable: pullRequest.mergeable,
    head: {
      sha: pullRequest.head,
      ref: pullRequest.branch,
      repo: { id: pullRequest.fork === undefined ? 901 : 902 },
    },
    base: { ref: pullRequest.base, repo: { id: 901 } },
    labels: pullRequest.labels.map((name) => ({ name })),
  };
}
