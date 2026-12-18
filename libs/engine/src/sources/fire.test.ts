import { expect, test } from 'bun:test';
import { defineSource } from '@boxxy/kit';
import { z } from 'zod';
import { fire } from './fire.ts';

function setupTest() {
  return {
    linkBroken: {
      kind: 'event',
      name: 'link-broken',
      payload: z.object({ linkID: z.string() }),
    } as const,
  };
}

test('it passes the parsed payload, the time and the live keys to the source', () => {
  const ctx = setupTest();

  const source = defineSource({
    name: 'fix-link',
    on: ctx.linkBroken,
    file: (fired) => [
      {
        key: `fix/${fired.payload.linkID}/${fired.live.length}`,
        type: 'fix',
        title: fired.at,
        body: 'Fix it.',
        fields: {},
      },
    ],
  });

  expect(
    fire({ source, at: '2026-12-19T10:00:00.000Z', payload: { linkID: 'l4' }, live: ['fix/l1/0'] }),
  ).toStrictEqual({
    ok: true,
    value: [
      {
        key: 'fix/l4/1',
        type: 'fix',
        title: '2026-12-19T10:00:00.000Z',
        body: 'Fix it.',
        fields: {},
      },
    ],
  });
});

test('it refuses a payload that fails the schema of the source trigger, without running the source', () => {
  const ctx = setupTest();

  const source = defineSource({
    name: 'fix-link',
    on: ctx.linkBroken,
    file: () => {
      throw new Error('ran');
    },
  });

  expect(fire({ source, at: 'now', payload: {}, live: [] })).toStrictEqual({
    ok: false,
    failure: {
      kind: 'payload-refused',
      source: 'fix-link',
      issues: ['linkID: Invalid input: expected string, received undefined'],
    },
  });
});

test('it faults a payload that an async refinement parses as threw', () => {
  const ctx = setupTest();

  const source = defineSource({
    name: 'fix-link',
    on: { ...ctx.linkBroken, payload: z.object({}).refine(() => Promise.resolve(true)) },
    file: () => [],
  });

  expect(fire({ source, at: 'now', payload: {}, live: [] })).toMatchObject({
    ok: false,
    failure: { kind: 'threw' },
  });
});

test('it faults a filing with an empty key as threw', () => {
  const ctx = setupTest();

  const source = defineSource({
    name: 'fix-link',
    on: ctx.linkBroken,
    file: () => [{ key: '', type: 'fix', title: 'Fix', fields: {} }],
  });

  expect(fire({ source, at: 'now', payload: { linkID: 'l4' }, live: [] })).toMatchObject({
    ok: false,
    failure: { kind: 'threw', message: expect.stringContaining('returned no list of filings') },
  });
});

test.each([
  ['a function', () => ({ pick: () => 1 })],
  ['a bigint', () => ({ count: 1n })],
  [
    'a cycle',
    () => {
      const link: Record<string, unknown> = {};

      link['self'] = link;

      return { link };
    },
  ],
])('it faults a filing whose fields hold %s as threw', (_name, makeFields) => {
  const ctx = setupTest();

  const source = defineSource({
    name: 'fix-link',
    on: ctx.linkBroken,
    file: () => [{ key: 'fix/1', type: 'fix', title: 'Fix', fields: makeFields() }],
  });

  expect(fire({ source, at: 'now', payload: { linkID: 'l4' }, live: [] })).toMatchObject({
    ok: false,
    failure: { kind: 'threw' },
  });
});

test('it drops an undefined field and keeps the rest of the filing', () => {
  const ctx = setupTest();

  const source = defineSource({
    name: 'fix-link',
    on: ctx.linkBroken,
    file: () => [
      { key: 'fix/1', type: 'fix', title: 'Fix', fields: { page: 'setup', words: undefined } },
    ],
  });

  expect(fire({ source, at: 'now', payload: { linkID: 'l4' }, live: [] })).toStrictEqual({
    ok: true,
    value: [{ key: 'fix/1', type: 'fix', title: 'Fix', fields: { page: 'setup' } }],
  });
});
