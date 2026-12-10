import { expect, test } from 'bun:test';
import { defineLimit, definePool, defineStep, defineWorker } from '@boxxy/kit';
import { z } from 'zod';
import { buildMockStoredWantedRun } from '../test-utils/build-mock-stored-wanted-run.ts';
import { pickClaim } from './pick-claim.ts';

function setupTest() {
  const agent = defineWorker({ name: 'agent', settings: z.object({}) });
  const script = defineWorker({ name: 'script', settings: z.object({}) });

  const review = defineStep({
    name: 'review',
    input: z.object({}),
    outcomes: { passed: z.object({}) },
  });

  return {
    agentSessions: defineLimit({ name: 'agent-sessions', max: 1, counts: { worker: agent } }),
    scripts: defineLimit({ name: 'scripts', max: 2, counts: { worker: script } }),
    reviews: definePool({ name: 'reviews', takes: { step: review }, order: () => [] }),
    all: definePool({ name: 'all', takes: {}, order: () => [] }),
  };
}

test('it takes the run with the lowest sort key that fits under the limit', () => {
  const ctx = setupTest();

  const blocked = buildMockStoredWantedRun({
    item: 'bx-1',
    pool: 'all',
    sortKey: [0],
    fields: { worker: 'agent' },
  });

  const fits = buildMockStoredWantedRun({
    item: 'bx-2',
    pool: 'all',
    sortKey: [1],
    fields: { worker: 'script' },
  });

  const later = buildMockStoredWantedRun({
    item: 'bx-3',
    pool: 'all',
    sortKey: [2],
    fields: { worker: 'script' },
  });

  expect(
    pickClaim({
      policy: { limits: [ctx.agentSessions, ctx.scripts], pools: [ctx.reviews, ctx.all] },
      runs: [later, blocked, fits],
      seatCounts: new Map([['agent-sessions', 1]]),
      backoffs: new Map(),
      now: 5000,
    }),
  ).toStrictEqual({ kind: 'claim', run: fits, pool: 'all', seats: ['scripts'] });
});

test('it takes a run of an earlier pool before a lower sort key of a later pool', () => {
  const ctx = setupTest();
  const review = buildMockStoredWantedRun({ item: 'bx-1', pool: 'reviews', sortKey: [9] });
  const other = buildMockStoredWantedRun({ item: 'bx-2', pool: 'all', sortKey: [0] });

  expect(
    pickClaim({
      policy: { limits: [], pools: [ctx.reviews, ctx.all] },
      runs: [other, review],
      seatCounts: new Map(),
      backoffs: new Map(),
      now: 5000,
    }),
  ).toStrictEqual({ kind: 'claim', run: review, pool: 'reviews', seats: [] });
});

test('it takes the oldest wanted run of two with equal sort keys', () => {
  const ctx = setupTest();
  const newer = buildMockStoredWantedRun({ item: 'bx-1', sortKey: [0], wantedAt: 2000 });
  const older = buildMockStoredWantedRun({ item: 'bx-2', sortKey: [0], wantedAt: 1000 });

  expect(
    pickClaim({
      policy: { limits: [], pools: [ctx.all] },
      runs: [newer, older],
      seatCounts: new Map(),
      backoffs: new Map(),
      now: 5000,
    }),
  ).toStrictEqual({ kind: 'claim', run: older, pool: 'all', seats: [] });
});

test('it skips every run of a stale item', () => {
  const ctx = setupTest();
  const stale = buildMockStoredWantedRun({ item: 'bx-1', sortKey: [0], stale: true });
  const fresh = buildMockStoredWantedRun({ item: 'bx-2', sortKey: [1] });

  expect(
    pickClaim({
      policy: { limits: [], pools: [ctx.all] },
      runs: [stale, fresh],
      seatCounts: new Map(),
      backoffs: new Map(),
      now: 5000,
    }),
  ).toStrictEqual({ kind: 'claim', run: fresh, pool: 'all', seats: [] });
});

test('it never takes a run that no listed pool holds', () => {
  const ctx = setupTest();
  const unpooled = buildMockStoredWantedRun({ pool: null, sortKey: null });
  const removedPool = buildMockStoredWantedRun({ item: 'bx-2', pool: 'gone' });

  expect(
    pickClaim({
      policy: { limits: [], pools: [ctx.all] },
      runs: [unpooled, removedPool],
      seatCounts: new Map(),
      backoffs: new Map(),
      now: 5000,
    }),
  ).toStrictEqual({ kind: 'none', waiting: 2, blocked: [] });
});

test('it counts each run a full limit blocks when no run fits', () => {
  const ctx = setupTest();

  expect(
    pickClaim({
      policy: { limits: [ctx.agentSessions], pools: [ctx.all] },
      runs: [
        buildMockStoredWantedRun({ item: 'bx-1', fields: { worker: 'agent' } }),
        buildMockStoredWantedRun({ item: 'bx-2', fields: { worker: 'agent' } }),
        buildMockStoredWantedRun({ item: 'bx-3', stale: true }),
      ],
      seatCounts: new Map([['agent-sessions', 1]]),
      backoffs: new Map(),
      now: 5000,
    }),
  ).toStrictEqual({ kind: 'none', waiting: 3, blocked: [{ limit: 'agent-sessions', waiting: 2 }] });
});

test('it takes a seat in each limit that counts the run', () => {
  const ctx = setupTest();
  const everything = defineLimit({ name: 'everything', max: 5, counts: {} });
  const run = buildMockStoredWantedRun({ fields: { worker: 'agent' } });

  expect(
    pickClaim({
      policy: { limits: [ctx.agentSessions, everything, ctx.scripts], pools: [ctx.all] },
      runs: [run],
      seatCounts: new Map([['everything', 4]]),
      backoffs: new Map(),
      now: 5000,
    }),
  ).toStrictEqual({ kind: 'claim', run, pool: 'all', seats: ['agent-sessions', 'everything'] });
});

test('it gives a free seat in a limit named like an object property', () => {
  const ctx = setupTest();
  const named = defineLimit({ name: 'toString', max: 1, counts: {} });
  const run = buildMockStoredWantedRun();

  expect(
    pickClaim({
      policy: { limits: [named], pools: [ctx.all] },
      runs: [run],
      seatCounts: new Map(),
      backoffs: new Map(),
      now: 5000,
    }),
  ).toStrictEqual({ kind: 'claim', run, pool: 'all', seats: ['toString'] });
});

test('it takes nothing from a pool that backs off, and claims from the next pool', () => {
  const ctx = setupTest();
  const review = buildMockStoredWantedRun({ item: 'bx-1', pool: 'reviews', sortKey: [0] });
  const other = buildMockStoredWantedRun({ item: 'bx-2', pool: 'all', sortKey: [9] });

  expect(
    pickClaim({
      policy: { limits: [], pools: [ctx.reviews, ctx.all] },
      runs: [review, other],
      seatCounts: new Map(),
      backoffs: new Map([['reviews', { returns: 1, until: 5001 }]]),
      now: 5000,
    }),
  ).toStrictEqual({ kind: 'claim', run: other, pool: 'all', seats: [] });
});

test('it claims from a pool again once its back-off ends', () => {
  const ctx = setupTest();
  const review = buildMockStoredWantedRun({ item: 'bx-1', pool: 'reviews', sortKey: [0] });

  expect(
    pickClaim({
      policy: { limits: [], pools: [ctx.reviews] },
      runs: [review],
      seatCounts: new Map(),
      backoffs: new Map([['reviews', { returns: 3, until: 5000 }]]),
      now: 5000,
    }),
  ).toStrictEqual({ kind: 'claim', run: review, pool: 'reviews', seats: [] });
});

test('it counts seats in the limits of a policy that a manifest names', () => {
  const blocked = buildMockStoredWantedRun({
    item: 'bx-1',
    pool: 'all',
    sortKey: [0],
    fields: { worker: 'agent' },
  });

  const fits = buildMockStoredWantedRun({
    item: 'bx-2',
    pool: 'all',
    sortKey: [1],
    fields: { worker: 'script' },
  });

  expect(
    pickClaim({
      policy: {
        limits: [
          { name: 'agent-sessions', max: 1, counts: { worker: ['agent'] } },
          { name: 'scripts', max: 2, counts: { worker: ['script'] } },
        ],
        pools: [{ name: 'all' }],
      },
      runs: [blocked, fits],
      seatCounts: new Map([['agent-sessions', 1]]),
      backoffs: new Map(),
      now: 5000,
    }),
  ).toStrictEqual({ kind: 'claim', run: fits, pool: 'all', seats: ['scripts'] });
});
