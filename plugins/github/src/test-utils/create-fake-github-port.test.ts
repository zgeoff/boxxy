import { expect, test } from 'bun:test';
import { createFakeGithubPort } from './create-fake-github-port.ts';

function setupTest() {
  return createFakeGithubPort({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: {},
        baseRequired: [],
      },
    },
    refusal: null,
    tryWork: [
      { ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/try_3/polish' },
      { ref: { repo: 'acme/widgets', number: 414 }, branch: 'try/try_4/polish' },
    ],
  });
}

test('it reads unreadable for a pull request it holds no reading of', async () => {
  const ctx = setupTest();

  await expect(
    ctx.port.readPullRequest({ repo: 'acme/widgets', number: 9 }, ['9f2c1ab'], []),
  ).resolves.toStrictEqual({
    kind: 'unreadable',
    reason: 'GitHub holds no pull request acme/widgets#9',
  });
});

test('it answers head-moved to a merge at a head other than the one it reads', async () => {
  const ctx = setupTest();

  const answer = ctx.port.merge({
    ref: { repo: 'acme/widgets', number: 412 },
    head: '1e0d3f4',
    method: 'merge',
    title: 'Add the widget polish',
  });

  await expect(answer).resolves.toStrictEqual({ kind: 'head-moved' });
});

test('it lists only the work of the try asked for, and records each close', async () => {
  const ctx = setupTest();

  const listed = await ctx.port.listTryWork('try_3');

  await ctx.port.closeTryWork({
    ref: { repo: 'acme/widgets', number: 413 },
    branch: 'try/try_3/polish',
  });

  expect({ listed, closed: ctx.closed, calls: ctx.calls }).toStrictEqual({
    listed: [{ ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/try_3/polish' }],
    closed: [{ ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/try_3/polish' }],
    calls: ['listTryWork', 'closeTryWork'],
  });
});

test('it lists the branches of the try that no close or delete took', async () => {
  const fake = createFakeGithubPort({
    pullRequests: {},
    refusal: null,
    tryWork: [{ ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/try_3/polish' }],
    tryBranches: [
      { repo: 'acme/widgets', branch: 'try/try_3/polish' },
      { repo: 'acme/widgets', branch: 'try/try_3/upload' },
      { repo: 'acme/widgets', branch: 'try/try_3/notes' },
      { repo: 'acme/widgets', branch: 'try/try_4/polish' },
    ],
  });

  await fake.port.closeTryWork({
    ref: { repo: 'acme/widgets', number: 413 },
    branch: 'try/try_3/polish',
  });

  await fake.port.removeTryBranch({ repo: 'acme/widgets', branch: 'try/try_3/notes' });

  await expect(fake.port.listTryBranches('try_3')).resolves.toStrictEqual([
    { repo: 'acme/widgets', branch: 'try/try_3/upload' },
  ]);
});

test('it reads moved, with no checks, for an open pull request at a head other than every head', async () => {
  const ctx = setupTest();
  const reading = ctx.port.readPullRequest({ repo: 'acme/widgets', number: 412 }, ['1e0d3f4'], []);

  await expect(reading).resolves.toStrictEqual({
    kind: 'read',
    githubID: 7001,
    title: 'Add the widget polish',
    head: '9f2c1ab',
    state: 'moved',
  });
});

test('it reads each later reading in turn after the first, and keeps the last', async () => {
  const fake = createFakeGithubPort({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: { build: 'pending' },
        baseRequired: [],
      },
    },
    laterReadings: {
      'acme/widgets#412': [
        {
          kind: 'read',
          githubID: 7001,
          title: 'Add the widget polish',
          head: '9f2c1ab',
          state: 'open',
          mergeable: 'clean',
          checks: { build: 'failure' },
          baseRequired: [],
        },
        {
          kind: 'read',
          githubID: 7001,
          title: 'Add the widget polish',
          head: '9f2c1ab',
          state: 'open',
          mergeable: 'clean',
          checks: { build: 'success' },
          baseRequired: [],
        },
      ],
    },
    refusal: null,
    tryWork: [],
  });

  const ref = { repo: 'acme/widgets', number: 412 };

  const first = await fake.port.readPullRequest(ref, ['9f2c1ab'], []);
  const second = await fake.port.readPullRequest(ref, ['9f2c1ab'], []);
  const third = await fake.port.readPullRequest(ref, ['9f2c1ab'], []);
  const fourth = await fake.port.readPullRequest(ref, ['9f2c1ab'], []);

  expect([first, second, third, fourth]).toStrictEqual([
    expect.objectContaining({ checks: { build: 'pending' } }),
    expect.objectContaining({ checks: { build: 'failure' } }),
    expect.objectContaining({ checks: { build: 'success' } }),
    expect.objectContaining({ checks: { build: 'success' } }),
  ]);
});
