import { expect, test } from 'bun:test';
import { createFakeGithubPort } from '../../test-utils/create-fake-github-port.ts';
import { removeTryWrites } from './remove-try-writes.ts';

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

  await removeTryWrites(fake.port, 't_91c2');

  expect(fake.closed).toStrictEqual([
    { ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/t_91c2/polish' },
    { ref: { repo: 'acme/gadgets', number: 27 }, branch: 'try/t_91c2/docs' },
  ]);
});

test('it deletes each branch of the try that has no open pull request', async () => {
  const fake = createFakeGithubPort({
    pullRequests: {},
    refusal: null,
    tryWork: [{ ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/t_91c2/polish' }],
    tryBranches: [
      { repo: 'acme/widgets', branch: 'try/t_91c2/polish' },
      { repo: 'acme/widgets', branch: 'try/t_91c2/upload' },
      { repo: 'acme/widgets', branch: 'try/t_4b0e/upload' },
    ],
  });

  await removeTryWrites(fake.port, 't_91c2');

  expect({ closed: fake.closed, removed: fake.removed }).toStrictEqual({
    closed: [{ ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/t_91c2/polish' }],
    removed: [{ repo: 'acme/widgets', branch: 'try/t_91c2/upload' }],
  });
});

test('it closes and deletes nothing for a try with nothing left', async () => {
  const fake = createFakeGithubPort({
    pullRequests: {},
    refusal: null,
    tryWork: [{ ref: { repo: 'acme/widgets', number: 414 }, branch: 'try/t_4b0e/polish' }],
    tryBranches: [{ repo: 'acme/widgets', branch: 'try/t_4b0e/polish' }],
  });

  await removeTryWrites(fake.port, 't_91c2');

  expect({ closed: fake.closed, removed: fake.removed }).toStrictEqual({ closed: [], removed: [] });
});
