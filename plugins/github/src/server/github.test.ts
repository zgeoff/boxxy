import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createFakeGitHub } from '@zgeoff/testing/github';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { mockNetwork } from '../test-utils/mock-network.ts';
import { github } from './github.ts';

function setupTest() {
  const clock = createFakeClock({ startMs: 1_700_000_000_000 });
  const fake = createFakeGitHub({ clock });
  const app = fake.apps.seed({ id: 1234 });

  mockNetwork.use(...fake.handlers);

  const plugin = github(
    {
      app: { id: app.id, privateKey: app.privateKey },
      repos: ['acme/widgets'],
      fetch: globalThis.fetch,
    },
    { clock },
  );

  const mergeJob = plugin.functions['merge-job'];

  invariant(mergeJob !== undefined, 'the plug-in hosts merge-job');

  // the second line of the key's PEM, which any copy of the key holds
  const [, keyLine] = app.privateKey.split('\n');

  invariant(keyLine !== undefined, 'the PEM has a body');

  return {
    fake,
    keyLine,
    plugin,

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
        .map((request) => `${request.method} ${request.path}`),
    installApp: () =>
      fake.installations.seed({
        id: 55,
        appID: app.id,
        repos: ['acme/widgets'],
        permissions: {
          checks: 'read',
          contents: 'write',
          pull_requests: 'write',
          statuses: 'read',
        },
      }),

    // the repo's open pull request 412 from `polish` into `main`, at the head given
    createPullRequest: (head: string) => {
      const repo = 'acme/widgets';
      const base = 'b45e000';

      fake.commits.seed({ repo, sha: base, files: { 'widget.txt': 'plain' } });
      fake.branches.seed({ repo, name: 'main', sha: base });
      fake.commits.seed({ repo, sha: head, parents: [base], files: { 'widget.txt': 'polished' } });
      fake.branches.seed({ repo, name: 'polish', sha: head });

      return fake.pulls.seed({
        repo,
        number: 412,
        id: 7001,
        title: 'Add the widget polish',
        head: 'polish',
      });
    },
    runMergeJob: (input: unknown) =>
      mergeJob.run(input, {
        settings: { method: 'squash' },
        signal: new AbortController().signal,
        attemptId: 'at_1',

        // a minute's timeout leaves no time to wait for a check
        timeoutMinutes: 1,
        try: null,
      }),
  };
}

test('it declares the merge step and its function, and hosts the function', () => {
  const ctx = setupTest();

  expect({
    name: ctx.plugin.plugin.name,
    steps: ctx.plugin.plugin.steps?.map((step) => step.name),
    functions: ctx.plugin.plugin.functions?.map((handle) => handle.name),
    hosted: Object.keys(ctx.plugin.functions),
    hosts: ctx.plugin.hosts,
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

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });
  ctx.installApp();
  ctx.createPullRequest('9f2c1ab');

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

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  const pullRequest = ctx.fake.pulls.read({ repo: 'acme/widgets', number: 412 });

  expect({ result, merges: ctx.listMerges() }).toStrictEqual({
    result: {
      outcome: 'merged',
      value: { commit: pullRequest?.mergeCommitSHA },
      touched: ['github:pull_request:7001'],
    },
    merges: ['PUT /repos/acme/widgets/pulls/412/merge'],
  });

  const merge = ctx.fake.requests.find((request) => request.method === 'PUT');

  invariant(merge !== undefined, 'the merge job sent a merge');

  expect(JSON.parse(merge.body)).toStrictEqual({
    sha: '9f2c1ab',
    merge_method: 'squash',
    commit_title: 'Add the widget polish',
  });
});

test('it answers stalled under a one-minute timeout when a check the base branch requires has no run', async () => {
  const ctx = setupTest();

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });
  ctx.installApp();
  ctx.createPullRequest('9f2c1ab');

  ctx.fake.branchRules.seed({
    repo: 'acme/widgets',
    branch: 'main',
    type: 'required_status_checks',
    parameters: {
      required_status_checks: [{ context: 'build' }],
      strict_required_status_checks_policy: false,
    },
  });

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  expect(result).toStrictEqual({
    outcome: 'stalled',
    value: { pending: ['build'] },
    touched: ['github:pull_request:7001'],
  });
});

test('it answers blocked for a repo the App is not installed on', async () => {
  const ctx = setupTest();

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  expect(result).toStrictEqual({
    outcome: 'blocked',
    value: { reason: 'the GitHub App is not installed on the repo acme/widgets' },
  });
});

test('it keeps the App key out of the result and stderr of a merge', async () => {
  const stderr = spyOn(process.stderr, 'write').mockImplementation(() => true);

  onTestFinished(() => {
    stderr.mockRestore();
  });

  const ctx = setupTest();

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });
  ctx.installApp();
  ctx.createPullRequest('9f2c1ab');

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  const seen = JSON.stringify({ result, stderr: stderr.mock.calls });

  expect({ outcome: result.outcome, holdsKey: seen.includes(ctx.keyLine) }).toStrictEqual({
    outcome: 'merged',
    holdsKey: false,
  });
});

test('it keeps the App key out of the error and stderr of a merge whose token mint fails', async () => {
  const stderr = spyOn(process.stderr, 'write').mockImplementation(() => true);

  onTestFinished(() => {
    stderr.mockRestore();
  });

  const ctx = setupTest();

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });
  ctx.installApp();

  ctx.fake.intercept((request, answer) =>
    request.url.endsWith('/access_tokens')
      ? Response.json({ message: 'Server Error' }, { status: 500 })
      : answer(),
  );

  const settled = await Promise.allSettled([
    ctx.runMergeJob({
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: [],
    }),
  ]);

  const [failure] = settled;

  invariant(failure?.status === 'rejected', 'the merge job resolved');
  invariant(Error.isError(failure.reason), 'the merge job threw a non-error');

  const seen = JSON.stringify({ stack: failure.reason.stack, stderr: stderr.mock.calls });

  expect({ message: failure.reason.message, holdsKey: seen.includes(ctx.keyLine) }).toStrictEqual({
    message: 'GitHub answered 500 to POST /app/installations/55/access_tokens',
    holdsKey: false,
  });
});

test("it answers refused with GitHub's message when GitHub forbids the App the merge", async () => {
  const ctx = setupTest();

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  ctx.fake.installations.seed({
    appID: 1234,
    repos: ['acme/widgets'],
    permissions: { checks: 'read', contents: 'read', pull_requests: 'write', statuses: 'read' },
  });

  ctx.createPullRequest('9f2c1ab');

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  expect(result).toStrictEqual({
    outcome: 'refused',
    value: { reason: 'Resource not accessible by integration' },
    touched: ['github:pull_request:7001'],
  });
});

test('it answers stale at a moved head without reading the checks there', async () => {
  const ctx = setupTest();

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });
  ctx.installApp();
  ctx.createPullRequest('1e0d3f4');

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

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

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });
  ctx.installApp();
  ctx.createPullRequest('9f2c1ab');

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

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  expect(result).toStrictEqual({
    outcome: 'repair',
    value: { cause: 'checks-red', failed: ['build'] },
    touched: ['github:pull_request:7001'],
  });
});

test('it throws and sends no merge when the head has more check runs than it reads', async () => {
  const ctx = setupTest();

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });
  ctx.installApp();
  ctx.createPullRequest('9f2c1ab');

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
    ctx.runMergeJob({
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: [],
    }),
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

  ctx.fake.repos.seed({ fullName: 'acme/widgets', private: true });

  await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  expect(ctx.readJwtTimes()).toStrictEqual([
    {
      // a minute before the clock, and nine minutes after it
      iat: 1_699_999_940,
      exp: 1_700_000_540,
      iss: '1234',
    },
  ]);
});
