import { expect, test } from 'bun:test';
import { createFakeGithubPort } from '../../test-utils/create-fake-github-port.ts';
import { removeTryPullRequests } from './remove-try-pull-requests.ts';

test('it closes the pull requests of the try and deletes their branches, and leaves every other', async () => {
  const fake = createFakeGithubPort({
    pullRequests: {},
    refusal: null,
    tryWork: [
      { ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/t_91c2/polish' },
      { ref: { repo: 'acme/gadgets', number: 27 }, branch: 'try/t_91c2/docs' },
      { ref: { repo: 'acme/widgets', number: 414 }, branch: 'try/t_4b0e/polish' },
    ],
  });

  await removeTryPullRequests(fake.port, 't_91c2');

  expect(fake.closed).toStrictEqual([
    { ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/t_91c2/polish' },
    { ref: { repo: 'acme/gadgets', number: 27 }, branch: 'try/t_91c2/docs' },
  ]);
});

test('it closes nothing for a try with no open pull request', async () => {
  const fake = createFakeGithubPort({
    pullRequests: {},
    refusal: null,
    tryWork: [{ ref: { repo: 'acme/widgets', number: 414 }, branch: 'try/t_4b0e/polish' }],
  });

  await removeTryPullRequests(fake.port, 't_91c2');

  expect(fake.closed).toStrictEqual([]);
});
