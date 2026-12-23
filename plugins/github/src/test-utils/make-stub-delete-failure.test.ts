import { expect, mock, test } from 'bun:test';
import { makeStubDeleteFailure } from './make-stub-delete-failure.ts';

function setupTest() {
  return { intercept: makeStubDeleteFailure(422, 'Cannot delete this protected branch') };
}

test('it answers a branch delete with the failure and never passes it on', async () => {
  const ctx = setupTest();
  const answer = mock(() => Promise.resolve(new Response(null, { status: 204 })));

  const response = await ctx.intercept(
    new Request('https://api.github.com/repos/acme/widgets/git/refs/heads/polish', {
      method: 'DELETE',
    }),
    answer,
  );

  expect({ status: response.status, body: await response.json() }).toStrictEqual({
    status: 422,
    body: { message: 'Cannot delete this protected branch' },
  });

  expect(answer).not.toHaveBeenCalled();
});

test('it keeps the answer of a request that deletes no branch', async () => {
  const ctx = setupTest();
  const pullRequest = Response.json({ number: 413 });

  const response = await ctx.intercept(
    new Request('https://api.github.com/repos/acme/widgets/pulls/413', { method: 'PATCH' }),
    () => Promise.resolve(pullRequest),
  );

  expect(response).toBe(pullRequest);
});
