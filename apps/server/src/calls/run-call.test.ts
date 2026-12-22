import { expect, test } from 'bun:test';
import { ORPCError } from '@orpc/server';
import type { CallContext, Middleware } from '../types.ts';
import { runCall } from './run-call.ts';

function setupTest() {
  const answered: string[] = [];

  const run = (middleware: readonly Middleware[], context: Partial<CallContext> = {}) =>
    runCall({
      name: 'versions.put',
      input: { commit: '4be1c0de', files: {} },
      context: {
        request: new Request('http://127.0.0.1/rpc/versions/put'),
        caller: null,
        depth: 0,
        ...context,
      },
      middleware,
      makeClient: () => {
        throw new Error('the test makes no client');
      },
      answer: (caller) => {
        answered.push(`versions.put as ${caller}`);

        return Promise.resolve({ hash: 'b3c1' });
      },
    });

  return { answered, run };
}

test('it refuses a call that no middleware names a caller for, and runs nothing', async () => {
  const ctx = setupTest();

  const end = await ctx.run([(_call, next) => next()]);

  expect({ end, answered: ctx.answered }).toStrictEqual({
    end: { kind: 'refused', reason: 'no caller', caller: null, target: {} },
    answered: [],
  });
});

test('it answers with the procedure once a middleware names the caller', async () => {
  const ctx = setupTest();

  const end = await ctx.run([
    (call, next) => {
      call.caller = 'owner';

      return next();
    },
  ]);

  expect({ end, answered: ctx.answered }).toStrictEqual({
    end: { kind: 'ok', value: { hash: 'b3c1' } },
    answered: ['versions.put as owner'],
  });
});

test('it refuses with the reason a middleware gives before next, and runs nothing after it', async () => {
  const ctx = setupTest();
  const reached: string[] = [];

  const end = await ctx.run([
    (call) => {
      call.caller = 'lead-agent';

      return Promise.resolve({ kind: 'refused', reason: 'only the owner puts a version' });
    },
    (_call, next) => {
      reached.push('second');

      return next();
    },
  ]);

  expect({ end, answered: ctx.answered, reached }).toStrictEqual({
    end: {
      kind: 'refused',
      reason: 'only the owner puts a version',
      caller: 'lead-agent',
      target: {},
    },
    answered: [],
    reached: [],
  });
});

test('it keeps the answer of next when a middleware returns another after it', async () => {
  const ctx = setupTest();

  const end = await ctx.run([
    async (call, next) => {
      call.caller = 'owner';

      await next();

      return { kind: 'refused', reason: 'too late to refuse' };
    },
  ]);

  expect({ end, answered: ctx.answered }).toStrictEqual({
    end: { kind: 'ok', value: { hash: 'b3c1' } },
    answered: ['versions.put as owner'],
  });
});

test('it gives a middleware that calls next twice the first answer, and runs the call once', async () => {
  const ctx = setupTest();
  const answers: unknown[] = [];

  await ctx.run([
    async (call, next) => {
      call.caller = 'owner';

      const first = await next();
      const second = await next();

      answers.push(first, second);

      return next();
    },
  ]);

  expect({ answers, answered: ctx.answered }).toStrictEqual({
    answers: [
      { kind: 'ok', value: { hash: 'b3c1' } },
      { kind: 'ok', value: { hash: 'b3c1' } },
    ],
    answered: ['versions.put as owner'],
  });
});

test('it refuses a call more than 4 calls deep before any middleware runs', async () => {
  const ctx = setupTest();
  const reached: string[] = [];

  const end = await ctx.run(
    [
      (_call, next) => {
        reached.push('first');

        return next();
      },
    ],
    { caller: 'owner', depth: 5 },
  );

  expect({ end, reached, answered: ctx.answered }).toStrictEqual({
    end: { kind: 'refused', reason: 'too deep', caller: 'owner', target: {} },
    reached: [],
    answered: [],
  });
});

test('it keeps the caller of a call made through a client, for the middleware to read', async () => {
  const ctx = setupTest();
  const callers: unknown[] = [];

  await ctx.run(
    [
      (call, next) => {
        callers.push(call.caller);

        return next();
      },
    ],
    { caller: 'auditor', depth: 1 },
  );

  expect(callers).toStrictEqual(['auditor']);
});

test('it passes the declared error the procedure throws to the middleware and back', async () => {
  const seen: unknown[] = [];

  const refusal = new ORPCError('version_refused', { message: 'The commit has 1 fault.' });

  const end = await runCall({
    name: 'versions.put',
    input: { commit: '4be1c0de', files: {} },
    context: { request: new Request('http://127.0.0.1/rpc'), caller: 'owner', depth: 0 },
    middleware: [
      async (_call, next) => {
        const answer = await next();

        seen.push(answer);

        return next();
      },
    ],
    makeClient: () => {
      throw new Error('the test makes no client');
    },
    answer: () => Promise.reject(refusal),
  });

  expect({ end, seen }).toStrictEqual({
    end: { kind: 'error', error: refusal },
    seen: [{ kind: 'error', code: 'version_refused', message: 'The commit has 1 fault.' }],
  });
});

test('it never runs the procedure when a middleware calls next after it refused', async () => {
  const ctx = setupTest();
  const kept: { next?: () => Promise<unknown> } = {};

  const end = await ctx.run([
    (call, next) => {
      call.caller = 'lead-agent';
      kept.next = next;

      return Promise.resolve({ kind: 'refused', reason: 'only the owner puts a version' });
    },
  ]);

  const late = kept.next?.();

  expect({ end, answered: ctx.answered }).toStrictEqual({
    end: {
      kind: 'refused',
      reason: 'only the owner puts a version',
      caller: 'lead-agent',
      target: {},
    },
    answered: [],
  });

  await expect(late).resolves.toStrictEqual({
    kind: 'refused',
    reason: 'next() after the middleware answered',
  });
});
