import { expect, test } from 'bun:test';
import { makeStubMintFailure } from './make-stub-mint-failure.ts';

function setupTest() {
  return { intercept: makeStubMintFailure(500, 'Server Error') };
}

test('it answers an accepted token mint with the failure', async () => {
  const ctx = setupTest();

  const response = await ctx.intercept(
    new Request('https://api.github.com/app/installations/55/access_tokens', { method: 'POST' }),
    () => Promise.resolve(Response.json({ token: 'ghs_1' }, { status: 201 })),
  );

  expect({ status: response.status, body: await response.json() }).toStrictEqual({
    status: 500,
    body: { message: 'Server Error' },
  });
});

test('it keeps the answer of a token mint that GitHub refuses', async () => {
  const ctx = setupTest();
  const refusal = Response.json({ message: 'Bad credentials' }, { status: 401 });

  const response = await ctx.intercept(
    new Request('https://api.github.com/app/installations/55/access_tokens', { method: 'POST' }),
    () => Promise.resolve(refusal),
  );

  expect(response).toBe(refusal);
});

test('it keeps the answer of a request that mints no token', async () => {
  const ctx = setupTest();
  const installation = Response.json({ id: 55 });

  const response = await ctx.intercept(
    new Request('https://api.github.com/repos/acme/widgets/installation'),
    () => Promise.resolve(installation),
  );

  expect(response).toBe(installation);
});
