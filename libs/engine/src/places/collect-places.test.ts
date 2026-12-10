import { expect, test } from 'bun:test';
import { definePool, defineStep } from '@boxxy/kit';
import { z } from 'zod';
import { collectPlaces } from './collect-places.ts';

function setupTest() {
  const build = defineStep({
    name: 'build',
    input: z.object({}),
    outcomes: { built: z.object({}) },
  });

  return { build };
}

test('it puts a run in the first pool that takes it, with that pool order', () => {
  const ctx = setupTest();

  const places = collectPlaces(
    [
      definePool({ name: 'builds', takes: { step: ctx.build }, order: (run) => [run.wantedAt] }),
      definePool({ name: 'all', takes: {}, order: () => [0] }),
    ],
    [
      {
        fields: { step: 'build' },
        view: { item: {}, step: 'build', recipe: 'build-v1', wantedAt: 2000, filedAt: 500 },
      },
      {
        fields: { step: 'review' },
        view: { item: {}, step: 'review', recipe: 'review-v1', wantedAt: 3000, filedAt: 500 },
      },
    ],
  );

  expect(places).toStrictEqual({
    ok: true,
    value: [
      { pool: 'builds', sortKey: [2000] },
      { pool: 'all', sortKey: [0] },
    ],
  });
});

test('it places a run that no pool takes in no pool', () => {
  const ctx = setupTest();

  const places = collectPlaces(
    [definePool({ name: 'builds', takes: { step: ctx.build }, order: () => [] })],
    [
      {
        fields: { step: 'review' },
        view: { item: {}, step: 'review', recipe: 'review-v1', wantedAt: 2000, filedAt: 500 },
      },
    ],
  );

  expect(places).toStrictEqual({ ok: true, value: [{ pool: null, sortKey: null }] });
});

test('it faults with threw when a pool order throws', () => {
  const places = collectPlaces(
    [
      definePool({
        name: 'all',
        takes: {},
        order: () => {
          throw new Error('no order today');
        },
      }),
    ],
    [
      {
        fields: {},
        view: { item: {}, step: 'build', recipe: 'build-v1', wantedAt: 2000, filedAt: 500 },
      },
    ],
  );

  expect(places).toStrictEqual({
    ok: false,
    failure: { kind: 'threw', message: 'no order today' },
  });
});
