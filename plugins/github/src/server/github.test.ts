import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createFakeGitHub } from '@zgeoff/testing/github';
import type { AppRecord } from '@zgeoff/testing/github';
import { HttpResponse, http } from 'msw';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { makeStubMintFailure } from '../test-utils/make-stub-mint-failure.ts';
import { mockNetwork } from '../test-utils/mock-network.ts';
import { github } from './github.ts';

interface PullRequestInput {
  readonly repo: string;
  readonly number: number;
  readonly id: number;
  readonly title: string;
  readonly base: string;
  readonly head: string;
  readonly headSHA: string;
}

interface MergeJobContext {
  readonly settings: { readonly method: 'squash' };
  readonly timeoutMinutes: number;
}

function setupTest() {
  const stderr = spyOn(process.stderr, 'write').mockImplementation(() => true);

  onTestFinished(() => {
    stderr.mockRestore();
  });

  const clock = createFakeClock();
  const fake = createFakeGitHub({ clock });

  mockNetwork.use(...fake.handlers);

  const createPlugin = (app: AppRecord) =>
    github(
      {
        app: { id: app.id, privateKey: app.privateKey },
        repos: ['acme/widgets'],
        fetch: globalThis.fetch,
      },
      { clock },
    );

  return {
    clock,
    createPlugin,
    fake,
    stderr,

    // the claims of each App JWT the plug-in sent, which an installation token never has
    readJwtTimes: () =>
      fake.requests.flatMap((request) => {
        const [, payload] = (request.headers['authorization'] ?? '').split('.');
        const times = z.object({ iat: z.number(), exp: z.number(), iss: z.string() });

        return payload === undefined
          ? []
          : [times.parse(JSON.parse(Buffer.from(payload, 'base64url').toString()))];
      }),
    listMerges: () =>
      fake.requests
        .filter((request) => request.method === 'PUT')
        .map((request) => {
          const body: unknown = JSON.parse(request.body);

          return { path: request.path, body };
        }),
    createPullRequest: (input: PullRequestInput) => {
      const { headSHA, ...pullRequest } = input;
      const repo = input.repo;
      const baseSHA = fake.commits.seed({ repo, files: { 'widget.txt': 'plain' } }).sha;

      fake.branches.seed({ repo, name: input.base, sha: baseSHA });

      fake.commits.seed({
        repo,
        sha: headSHA,
        parents: [baseSHA],
        files: { 'widget.txt': 'polished' },
      });

      fake.branches.seed({ repo, name: input.head, sha: headSHA });

      return fake.pulls.seed(pullRequest);
    },
    runMergeJob: (app: AppRecord, input: unknown, context: MergeJobContext) => {
      const mergeJob = createPlugin(app).functions['merge-job'];

      invariant(mergeJob !== undefined, 'the plug-in hosts merge-job');

      return mergeJob.run(input, {
        ...context,
        signal: new AbortController().signal,
        attemptId: 'at_1',
        try: null,
      });
    },
  };
}

test('it declares the merge step and its function, and hosts the function', () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });
  const plugin = ctx.createPlugin(app);

  expect({
    name: plugin.plugin.name,
    steps: plugin.plugin.steps?.map((step) => step.name),
    functions: plugin.plugin.functions?.map((handle) => handle.name),
    hosted: Object.keys(plugin.functions),
    hosts: plugin.hosts,
  }).toStrictEqual({
    name: 'github',
    steps: ['merge'],
    functions: ['merge-job'],
    hosted: ['merge-job'],
    hosts: {},
  });
});

test('it merges as the App at the head and reports the pull request by its GitHub id', async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest({
    repo: 'acme/widgets',
    number: 412,
    id: 7001,
    title: 'Add the widget polish',
    base: 'main',
    head: 'polish',
    headSHA: '9f2c1ab',
  });

  ctx.fake.branchRules.seed({
    repo: 'acme/widgets',
    branch: 'main',
    type: 'required_status_checks',
    parameters: {
      required_status_checks: [{ context: 'build' }],
      strict_required_status_checks_policy: false,
    },
  });

  ctx.fake.branches.update({ repo: 'acme/widgets', name: 'main' }, { requiredChecks: ['lint'] });

  ctx.fake.checkRuns.seed({
    id: 1,
    repo: 'acme/widgets',
    sha: '9f2c1ab',
    name: 'build',
    conclusion: 'success',
  });

  ctx.fake.statuses.seed({
    repo: 'acme/widgets',
    sha: '9f2c1ab',
    context: 'lint',
    state: 'success',
  });

  const result = await ctx.runMergeJob(
    app,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: [],
    },
    { settings: { method: 'squash' }, timeoutMinutes: 1 },
  );

  const pullRequest = ctx.fake.pulls.read({ repo: 'acme/widgets', number: 412 });

  expect({ result, merges: ctx.listMerges() }).toStrictEqual({
    result: {
      outcome: 'merged',
      value: { commit: pullRequest?.mergeCommitSHA },
      touched: ['github:pull_request:7001'],
    },
    merges: [
      {
        path: '/repos/acme/widgets/pulls/412/merge',
        body: { sha: '9f2c1ab', merge_method: 'squash', commit_title: 'Add the widget polish' },
      },
    ],
  });
});

test('it answers stalled under a one-minute timeout when a check the base branch requires has no run', async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest({
    repo: 'acme/widgets',
    number: 412,
    id: 7001,
    title: 'Add the widget polish',
    base: 'main',
    head: 'polish',
    headSHA: '9f2c1ab',
  });

  ctx.fake.branchRules.seed({
    repo: 'acme/widgets',
    branch: 'main',
    type: 'required_status_checks',
    parameters: {
      required_status_checks: [{ context: 'build' }],
      strict_required_status_checks_policy: false,
    },
  });

  const result = await ctx.runMergeJob(
    app,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: [],
    },
    { settings: { method: 'squash' }, timeoutMinutes: 1 },
  );

  expect(result).toStrictEqual({
    outcome: 'stalled',
    value: { pending: ['build'] },
    touched: ['github:pull_request:7001'],
  });
});

test('it answers blocked for a repo the App is not installed on', async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  const result = await ctx.runMergeJob(
    app,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: [],
    },
    { settings: { method: 'squash' }, timeoutMinutes: 1 },
  );

  expect(result).toStrictEqual({
    outcome: 'blocked',
    value: { reason: 'the GitHub App is not installed on the repo acme/widgets' },
  });
});

test('it keeps the App key out of the result and stderr of a merge', async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest({
    repo: 'acme/widgets',
    number: 412,
    id: 7001,
    title: 'Add the widget polish',
    base: 'main',
    head: 'polish',
    headSHA: '9f2c1ab',
  });

  const result = await ctx.runMergeJob(
    app,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: [],
    },
    { settings: { method: 'squash' }, timeoutMinutes: 1 },
  );

  // the second line of the key's PEM, which any copy of the key holds
  const [, keyLine] = app.privateKey.split('\n');

  invariant(keyLine !== undefined, 'the PEM has a body');

  const seen = JSON.stringify({ result, stderr: ctx.stderr.mock.calls });

  expect({ outcome: result.outcome, holdsKey: seen.includes(keyLine) }).toStrictEqual({
    outcome: 'merged',
    holdsKey: false,
  });
});

test('it keeps the App key out of the error and stderr of a merge whose token mint fails', async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
  });

  ctx.fake.intercept(makeStubMintFailure(500, 'Server Error'));

  const settled = await Promise.allSettled([
    ctx.runMergeJob(
      app,
      {
        pullRequest: { repo: 'acme/widgets', number: 412 },
        heads: ['9f2c1ab'],
        checks: [],
      },
      { settings: { method: 'squash' }, timeoutMinutes: 1 },
    ),
  ]);

  const [failure] = settled;

  invariant(failure?.status === 'rejected', 'the merge job resolved');
  invariant(Error.isError(failure.reason), 'the merge job threw a non-error');

  // the second line of the key's PEM, which any copy of the key holds
  const [, keyLine] = app.privateKey.split('\n');

  invariant(keyLine !== undefined, 'the PEM has a body');

  const seen = JSON.stringify({ stack: failure.reason.stack, stderr: ctx.stderr.mock.calls });

  expect({ message: failure.reason.message, holdsKey: seen.includes(keyLine) }).toStrictEqual({
    message: 'GitHub answered 500 to POST /app/installations/55/access_tokens',
    holdsKey: false,
  });
});

test("it answers refused with GitHub's message when GitHub forbids the App the merge", async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'read', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest({
    repo: 'acme/widgets',
    number: 412,
    id: 7001,
    title: 'Add the widget polish',
    base: 'main',
    head: 'polish',
    headSHA: '9f2c1ab',
  });

  const result = await ctx.runMergeJob(
    app,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: [],
    },
    { settings: { method: 'squash' }, timeoutMinutes: 1 },
  );

  expect({ result, merges: ctx.listMerges() }).toStrictEqual({
    result: {
      outcome: 'refused',
      value: { reason: 'Resource not accessible by integration' },
      touched: ['github:pull_request:7001'],
    },
    merges: [
      {
        path: '/repos/acme/widgets/pulls/412/merge',
        body: { sha: '9f2c1ab', merge_method: 'squash', commit_title: 'Add the widget polish' },
      },
    ],
  });
});

test('it answers refused with the status when GitHub refuses the merge with no message', async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest({
    repo: 'acme/widgets',
    number: 412,
    id: 7001,
    title: 'Add the widget polish',
    base: 'main',
    head: 'polish',
    headSHA: '9f2c1ab',
  });

  mockNetwork.use(
    http.put('https://api.github.com/repos/acme/widgets/pulls/412/merge', () =>
      HttpResponse.text('', { status: 405 }),
    ),
  );

  const result = await ctx.runMergeJob(
    app,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: [],
    },
    { settings: { method: 'squash' }, timeoutMinutes: 1 },
  );

  expect(result).toStrictEqual({
    outcome: 'refused',
    value: { reason: 'GitHub answered 405 to PUT /repos/acme/widgets/pulls/412/merge' },
    touched: ['github:pull_request:7001'],
  });
});

test('it answers stale at a moved head without reading the checks there', async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest({
    repo: 'acme/widgets',
    number: 412,
    id: 7001,
    title: 'Add the widget polish',
    base: 'main',
    head: 'polish',
    headSHA: '1e0d3f4',
  });

  const result = await ctx.runMergeJob(
    app,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: [],
    },
    { settings: { method: 'squash' }, timeoutMinutes: 1 },
  );

  expect({
    result,
    checkReads: ctx.fake.requests.filter((request) => request.path.includes('/commits/')),
  }).toStrictEqual({
    result: { outcome: 'stale', value: { head: '1e0d3f4' }, touched: ['github:pull_request:7001'] },
    checkReads: [],
  });
});

test("it answers repair when one App's run of a required check is red and another App's newer run is green", async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest({
    repo: 'acme/widgets',
    number: 412,
    id: 7001,
    title: 'Add the widget polish',
    base: 'main',
    head: 'polish',
    headSHA: '9f2c1ab',
  });

  ctx.fake.branchRules.seed({
    repo: 'acme/widgets',
    branch: 'main',
    type: 'required_status_checks',
    parameters: {
      required_status_checks: [{ context: 'build' }],
      strict_required_status_checks_policy: false,
    },
  });

  ctx.fake.checkRuns.seed({
    id: 4,
    repo: 'acme/widgets',
    sha: '9f2c1ab',
    appID: 15_368,
    name: 'build',
    conclusion: 'failure',
  });

  ctx.fake.checkRuns.seed({
    id: 8,
    repo: 'acme/widgets',
    sha: '9f2c1ab',
    appID: 90_210,
    name: 'build',
    conclusion: 'success',
  });

  const result = await ctx.runMergeJob(
    app,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: [],
    },
    { settings: { method: 'squash' }, timeoutMinutes: 1 },
  );

  expect(result).toStrictEqual({
    outcome: 'repair',
    value: { cause: 'checks-red', failed: ['build'] },
    touched: ['github:pull_request:7001'],
  });
});

test("it answers repair when one workflow's run of a check is red and another workflow's newer run is green", async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest({
    repo: 'acme/widgets',
    number: 412,
    id: 7001,
    title: 'Add the widget polish',
    base: 'main',
    head: 'polish',
    headSHA: '9f2c1ab',
  });

  // GitHub's `latest` filter keeps a run from each suite, and the shared fake keeps one per name
  mockNetwork.use(
    http.get('https://api.github.com/repos/acme/widgets/commits/9f2c1ab/check-runs', () =>
      HttpResponse.json({
        total_count: 2,
        check_runs: [
          {
            id: 4,
            app: { id: 15_368 },
            check_suite: { id: 70 },
            name: 'test',
            status: 'completed',
            conclusion: 'failure',
          },
          {
            id: 8,
            app: { id: 15_368 },
            check_suite: { id: 71 },
            name: 'test',
            status: 'completed',
            conclusion: 'success',
          },
        ],
      }),
    ),
    http.get('https://api.github.com/repos/acme/widgets/actions/runs', () =>
      HttpResponse.json({
        total_count: 2,
        workflow_runs: [
          {
            check_suite_id: 70,
            workflow_id: 7,
            event: 'pull_request',
            head_branch: 'polish',
            run_number: 1,
          },
          {
            check_suite_id: 71,
            workflow_id: 9,
            event: 'pull_request',
            head_branch: 'polish',
            run_number: 2,
          },
        ],
      }),
    ),
  );

  const result = await ctx.runMergeJob(
    app,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: ['test'],
    },
    { settings: { method: 'squash' }, timeoutMinutes: 1 },
  );

  expect({ result, merges: ctx.listMerges() }).toStrictEqual({
    result: {
      outcome: 'repair',
      value: { cause: 'checks-red', failed: ['test'] },
      touched: ['github:pull_request:7001'],
    },
    merges: [],
  });
});

test('it merges when the same workflow ran again after its cancelled run and is green', async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest({
    repo: 'acme/widgets',
    number: 412,
    id: 7001,
    title: 'Add the widget polish',
    base: 'main',
    head: 'polish',
    headSHA: '9f2c1ab',
  });

  // GitHub's `latest` filter keeps a run from each suite, and the shared fake keeps one per name
  mockNetwork.use(
    http.get('https://api.github.com/repos/acme/widgets/commits/9f2c1ab/check-runs', () =>
      HttpResponse.json({
        total_count: 2,
        check_runs: [
          {
            id: 4,
            app: { id: 15_368 },
            check_suite: { id: 70 },
            name: 'test',
            status: 'completed',
            conclusion: 'cancelled',
          },
          {
            id: 8,
            app: { id: 15_368 },
            check_suite: { id: 71 },
            name: 'test',
            status: 'completed',
            conclusion: 'success',
          },
        ],
      }),
    ),
    http.get('https://api.github.com/repos/acme/widgets/actions/runs', () =>
      HttpResponse.json({
        total_count: 2,
        workflow_runs: [
          {
            check_suite_id: 70,
            workflow_id: 7,
            event: 'pull_request',
            head_branch: 'polish',
            run_number: 1,
          },
          {
            check_suite_id: 71,
            workflow_id: 7,
            event: 'pull_request',
            head_branch: 'polish',
            run_number: 2,
          },
        ],
      }),
    ),
  );

  const result = await ctx.runMergeJob(
    app,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: ['test'],
    },
    { settings: { method: 'squash' }, timeoutMinutes: 1 },
  );

  const pullRequest = ctx.fake.pulls.read({ repo: 'acme/widgets', number: 412 });

  expect({ result, merges: ctx.listMerges() }).toStrictEqual({
    result: {
      outcome: 'merged',
      value: { commit: pullRequest?.mergeCommitSHA },
      touched: ['github:pull_request:7001'],
    },
    merges: [
      {
        path: '/repos/acme/widgets/pulls/412/merge',
        body: { sha: '9f2c1ab', merge_method: 'squash', commit_title: 'Add the widget polish' },
      },
    ],
  });
});

test('it merges beside a red manual run of a check that is green for the pull request', async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest({
    repo: 'acme/widgets',
    number: 412,
    id: 7001,
    title: 'Add the widget polish',
    base: 'main',
    head: 'polish',
    headSHA: '9f2c1ab',
  });

  // GitHub's `latest` filter keeps a run from each suite, and the shared fake keeps one per name
  mockNetwork.use(
    http.get('https://api.github.com/repos/acme/widgets/commits/9f2c1ab/check-runs', () =>
      HttpResponse.json({
        total_count: 2,
        check_runs: [
          {
            id: 4,
            app: { id: 15_368 },
            check_suite: { id: 70 },
            name: 'test',
            status: 'completed',
            conclusion: 'failure',
          },
          {
            id: 8,
            app: { id: 15_368 },
            check_suite: { id: 71 },
            name: 'test',
            status: 'completed',
            conclusion: 'success',
          },
        ],
      }),
    ),
    http.get('https://api.github.com/repos/acme/widgets/actions/runs', () =>
      HttpResponse.json({
        total_count: 2,
        workflow_runs: [
          {
            check_suite_id: 70,
            workflow_id: 7,
            event: 'workflow_dispatch',
            head_branch: 'polish',
            run_number: 1,
          },
          {
            check_suite_id: 71,
            workflow_id: 7,
            event: 'pull_request',
            head_branch: 'polish',
            run_number: 2,
          },
        ],
      }),
    ),
  );

  const result = await ctx.runMergeJob(
    app,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: ['test'],
    },
    { settings: { method: 'squash' }, timeoutMinutes: 1 },
  );

  const pullRequest = ctx.fake.pulls.read({ repo: 'acme/widgets', number: 412 });

  expect({ result, merges: ctx.listMerges() }).toStrictEqual({
    result: {
      outcome: 'merged',
      value: { commit: pullRequest?.mergeCommitSHA },
      touched: ['github:pull_request:7001'],
    },
    merges: [
      {
        path: '/repos/acme/widgets/pulls/412/merge',
        body: { sha: '9f2c1ab', merge_method: 'squash', commit_title: 'Add the widget polish' },
      },
    ],
  });
});

test.each([403, 404])(
  'it answers blocked with the permission to give when GitHub answers %i to the workflow runs that tell two checks apart',
  async (status) => {
    const ctx = setupTest();
    const app = ctx.fake.apps.seed({ id: 1234 });

    ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

    ctx.fake.installations.seed({
      id: 55,
      appID: app.id,
      repos: ['acme/widgets'],
      permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
    });

    ctx.createPullRequest({
      repo: 'acme/widgets',
      number: 412,
      id: 7001,
      title: 'Add the widget polish',
      base: 'main',
      head: 'polish',
      headSHA: '9f2c1ab',
    });

    // GitHub's `latest` filter keeps a run from each suite, and the shared fake keeps one per name
    mockNetwork.use(
      http.get('https://api.github.com/repos/acme/widgets/commits/9f2c1ab/check-runs', () =>
        HttpResponse.json({
          total_count: 2,
          check_runs: [
            {
              id: 4,
              app: { id: 15_368 },
              check_suite: { id: 70 },
              name: 'test',
              status: 'completed',
              conclusion: 'failure',
            },
            {
              id: 8,
              app: { id: 15_368 },
              check_suite: { id: 71 },
              name: 'test',
              status: 'completed',
              conclusion: 'success',
            },
          ],
        }),
      ),
      http.get('https://api.github.com/repos/acme/widgets/actions/runs', () =>
        HttpResponse.json({ message: 'Resource not accessible by integration' }, { status }),
      ),
    );

    const result = await ctx.runMergeJob(
      app,
      {
        pullRequest: { repo: 'acme/widgets', number: 412 },
        heads: ['9f2c1ab'],
        checks: ['test'],
      },
      { settings: { method: 'squash' }, timeoutMinutes: 1 },
    );

    expect({ result, merges: ctx.listMerges() }).toStrictEqual({
      result: {
        outcome: 'blocked',
        value: {
          reason: `GitHub answered ${status} to the list of workflow runs of the repo acme/widgets, which tells apart the workflows that share a check's name: give the GitHub App read access to Actions, or try again later if its rate limit is spent`,
        },
      },
      merges: [],
    });
  },
);

test('it throws and sends no merge when GitHub answers 500 to the workflow runs that tell two checks apart', async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest({
    repo: 'acme/widgets',
    number: 412,
    id: 7001,
    title: 'Add the widget polish',
    base: 'main',
    head: 'polish',
    headSHA: '9f2c1ab',
  });

  // GitHub's `latest` filter keeps a run from each suite, and the shared fake keeps one per name
  mockNetwork.use(
    http.get('https://api.github.com/repos/acme/widgets/commits/9f2c1ab/check-runs', () =>
      HttpResponse.json({
        total_count: 2,
        check_runs: [
          {
            id: 4,
            app: { id: 15_368 },
            check_suite: { id: 70 },
            name: 'test',
            status: 'completed',
            conclusion: 'failure',
          },
          {
            id: 8,
            app: { id: 15_368 },
            check_suite: { id: 71 },
            name: 'test',
            status: 'completed',
            conclusion: 'success',
          },
        ],
      }),
    ),
    http.get('https://api.github.com/repos/acme/widgets/actions/runs', () =>
      HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
    ),
  );

  const settled = await Promise.allSettled([
    ctx.runMergeJob(
      app,
      {
        pullRequest: { repo: 'acme/widgets', number: 412 },
        heads: ['9f2c1ab'],
        checks: ['test'],
      },
      { settings: { method: 'squash' }, timeoutMinutes: 1 },
    ),
  ]);

  const [failure] = settled;

  invariant(failure?.status === 'rejected', 'the merge job resolved');
  invariant(Error.isError(failure.reason), 'the merge job threw a non-error');

  expect({ message: failure.reason.message, merges: ctx.listMerges() }).toStrictEqual({
    message:
      'GitHub answered 500 to GET /repos/acme/widgets/actions/runs?head_sha=9f2c1ab&per_page=100&page=1',
    merges: [],
  });
});

test.each([
  {
    runs: 'every run of a check is red',
    appIDs: [15_368, 15_368],
    conclusions: ['failure', 'failure'],
  },
  {
    runs: "the red run is its App's only one",
    appIDs: [90_210, 15_368],
    conclusions: ['failure', 'success'],
  },
])('it answers repair without reading the workflow runs when $runs', async (row) => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest({
    repo: 'acme/widgets',
    number: 412,
    id: 7001,
    title: 'Add the widget polish',
    base: 'main',
    head: 'polish',
    headSHA: '9f2c1ab',
  });

  // GitHub's `latest` filter keeps a run from each suite, and the shared fake keeps one per name
  mockNetwork.use(
    http.get('https://api.github.com/repos/acme/widgets/commits/9f2c1ab/check-runs', () =>
      HttpResponse.json({
        total_count: 3,
        check_runs: [
          {
            id: 4,
            app: { id: row.appIDs[0] },
            check_suite: { id: 70 },
            name: 'test',
            status: 'completed',
            conclusion: row.conclusions[0],
          },
          {
            id: 8,
            app: { id: row.appIDs[1] },
            check_suite: { id: 71 },
            name: 'test',
            status: 'completed',
            conclusion: row.conclusions[1],
          },
          {
            id: 9,
            app: { id: row.appIDs[1] },
            check_suite: { id: 72 },
            name: 'test',
            status: 'completed',
            conclusion: row.conclusions[1],
          },
        ],
      }),
    ),
    http.get('https://api.github.com/repos/acme/widgets/actions/runs', () =>
      HttpResponse.json({ message: 'Resource not accessible by integration' }, { status: 403 }),
    ),
  );

  const result = await ctx.runMergeJob(
    app,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: ['test'],
    },
    { settings: { method: 'squash' }, timeoutMinutes: 1 },
  );

  expect(result).toStrictEqual({
    outcome: 'repair',
    value: { cause: 'checks-red', failed: ['test'] },
    touched: ['github:pull_request:7001'],
  });
});

test('it throws and sends no merge when the head has more check runs than it reads', async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    id: 55,
    appID: app.id,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'write', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest({
    repo: 'acme/widgets',
    number: 412,
    id: 7001,
    title: 'Add the widget polish',
    base: 'main',
    head: 'polish',
    headSHA: '9f2c1ab',
  });

  for (let id = 1; id <= 301; id += 1) {
    ctx.fake.checkRuns.seed({
      id,
      repo: 'acme/widgets',
      sha: '9f2c1ab',
      appID: 15_368,
      name: `shard ${id}`,
      conclusion: 'success',
    });
  }

  const settled = await Promise.allSettled([
    ctx.runMergeJob(
      app,
      {
        pullRequest: { repo: 'acme/widgets', number: 412 },
        heads: ['9f2c1ab'],
        checks: [],
      },
      { settings: { method: 'squash' }, timeoutMinutes: 1 },
    ),
  ]);

  const [failure] = settled;

  invariant(failure?.status === 'rejected', 'the merge job resolved');
  invariant(Error.isError(failure.reason), 'the merge job threw a non-error');

  expect({
    message: failure.reason.message,
    merges: ctx.listMerges(),
  }).toStrictEqual({
    message:
      'GitHub gave more than 300 check runs for GET /repos/acme/widgets/commits/9f2c1ab/check-runs',
    merges: [],
  });
});

test('it signs the App JWT at the time of the clock it is given', async () => {
  const ctx = setupTest();
  const app = ctx.fake.apps.seed({ id: 1234 });

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });
  ctx.clock.advance(1_700_000_000_000);

  await ctx.runMergeJob(
    app,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: [],
    },
    { settings: { method: 'squash' }, timeoutMinutes: 1 },
  );

  expect(ctx.readJwtTimes()).toStrictEqual([
    {
      // a minute before the clock, and nine minutes after it
      iat: 1_699_999_940,
      exp: 1_700_000_540,
      iss: '1234',
    },
  ]);
});
