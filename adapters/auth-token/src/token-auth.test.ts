import { expect, test } from 'bun:test';
import { tokenAuth } from './token-auth.ts';
import type { TokenCall } from './token-auth.ts';

function setupTest() {
  return {
    send: async (
      tokens: Readonly<Record<string, string>>,
      headers: Readonly<Record<string, string>>,
      caller?: string,
    ) => {
      const middleware = tokenAuth({ tokens });

      const call: TokenCall = {
        request: new Request('http://127.0.0.1/rpc', { headers }),
        ...(caller === undefined ? {} : { caller }),
      };

      const answer = await middleware(call, () => Promise.resolve('passed on'));

      return { caller: call.caller, answer };
    },
  };
}

test('it names the caller whose token the call carries', async () => {
  const ctx = setupTest();

  const sent = await ctx.send(
    { owner: 'tok-owner-7f3a', 'lead-agent': 'tok-lead-91c2' },
    { authorization: 'Bearer tok-lead-91c2' },
  );

  expect(sent).toStrictEqual({ caller: 'lead-agent', answer: 'passed on' });
});

test.each([
  ['an unknown token', { authorization: 'Bearer tok-stranger-0000' }],
  ['no authorization header', {}],
  ['a token that is not a bearer token', { authorization: 'Basic tok-owner-7f3a' }],
])('it names no caller and passes the call on for %s', async (_, headers) => {
  const ctx = setupTest();

  const sent = await ctx.send({ owner: 'tok-owner-7f3a', 'lead-agent': 'tok-lead-91c2' }, headers);

  expect(sent).toStrictEqual({ caller: undefined, answer: 'passed on' });
});

test('it leaves a caller already set as it is', async () => {
  const ctx = setupTest();

  const sent = await ctx.send(
    { owner: 'tok-owner-7f3a', 'lead-agent': 'tok-lead-91c2' },
    { authorization: 'Bearer tok-owner-7f3a' },
    'lead-agent',
  );

  expect(sent).toStrictEqual({ caller: 'lead-agent', answer: 'passed on' });
});

test('it refuses two callers that share a token', () => {
  expect(() =>
    tokenAuth({ tokens: { owner: 'tok-shared-55aa', 'lead-agent': 'tok-shared-55aa' } }),
  ).toThrowWithMessage(Error, /owner and lead-agent share a token/u);
});
