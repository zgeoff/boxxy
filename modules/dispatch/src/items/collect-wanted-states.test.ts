import { expect, test } from 'bun:test';
import { buildMockStoredAttempt } from '../test-utils/build-mock-stored-attempt.ts';
import { buildMockStoredWantedRun } from '../test-utils/build-mock-stored-wanted-run.ts';
import { collectWantedStates } from './collect-wanted-states.ts';

test('it counts the fresh runs of its pool that the claim takes first', () => {
  const run = buildMockStoredWantedRun({ item: 'bx-2', key: 'review/1', sortKey: [5] });

  const states = collectWantedStates({
    item: 'bx-2',
    verdict: { kind: 'waiting' },
    runs: [
      run,
      buildMockStoredWantedRun({ item: 'bx-1', sortKey: [1] }),
      buildMockStoredWantedRun({ item: 'bx-3', sortKey: [3], stale: true }),
      buildMockStoredWantedRun({ item: 'bx-4', sortKey: [2], pool: 'reviews' }),
      buildMockStoredWantedRun({ item: 'bx-5', sortKey: [9] }),
    ],
    attempts: [],
    seatCounts: new Map(),
    policy: { limits: [], pools: [{ name: 'all' }] },
    backoffs: new Map(),
    now: 5000,
    returns: {},
  });

  expect(states).toStrictEqual([
    {
      key: 'review/1',
      state: 'wanted',
      pool: 'all',
      ahead: 1,
      limits: [],
      returned: null,
      returnedDetail: null,
      pausedUntil: null,
    },
  ]);
});

test('it leaves out of the count ahead a run that a full limit keeps the claim from taking', () => {
  const run = buildMockStoredWantedRun({
    item: 'bx-2',
    sortKey: [5],
    fields: { worker: 'script' },
  });

  const states = collectWantedStates({
    item: 'bx-2',
    verdict: { kind: 'waiting' },
    runs: [
      run,
      buildMockStoredWantedRun({ item: 'bx-1', sortKey: [1], fields: { worker: 'agent' } }),
    ],
    attempts: [],
    seatCounts: new Map([['agent-sessions', 1]]),
    policy: {
      limits: [{ name: 'agent-sessions', max: 1, counts: { worker: ['agent'] } }],
      pools: [{ name: 'all' }],
    },
    backoffs: new Map(),
    now: 5000,
    returns: {},
  });

  expect(states).toStrictEqual([
    {
      key: 'build/1',
      state: 'wanted',
      pool: 'all',
      ahead: 0,
      limits: [],
      returned: null,
      returnedDetail: null,
      pausedUntil: null,
    },
  ]);
});

test('it names each full limit that counts a waiting run', () => {
  const states = collectWantedStates({
    item: 'bx-1',
    verdict: { kind: 'waiting' },
    runs: [buildMockStoredWantedRun({ item: 'bx-1', fields: { worker: 'agent' } })],
    attempts: [],
    seatCounts: new Map([
      ['agent-sessions', 7],
      ['agents-left', 1],
    ]),
    policy: {
      limits: [
        { name: 'agent-sessions', max: 7, counts: { worker: ['agent'] } },
        { name: 'agents-left', max: 3, counts: { worker: ['agent'] } },
        { name: 'scripts', max: 0, counts: { worker: ['script'] } },
      ],
      pools: [{ name: 'all' }],
    },
    backoffs: new Map(),
    now: 5000,
    returns: {},
  });

  expect(states).toStrictEqual([
    {
      key: 'build/1',
      state: 'wanted',
      pool: 'all',
      ahead: 0,
      limits: [{ name: 'agent-sessions', max: 7, held: 7 }],
      returned: null,
      returnedDetail: null,
      pausedUntil: null,
    },
  ]);
});

test('it gives a run that no pool takes no count ahead', () => {
  const states = collectWantedStates({
    item: 'bx-1',
    verdict: { kind: 'waiting' },
    runs: [buildMockStoredWantedRun({ item: 'bx-1', pool: null, sortKey: null })],
    attempts: [],
    seatCounts: new Map(),
    policy: { limits: [], pools: [] },
    backoffs: new Map(),
    now: 5000,
    returns: {},
  });

  expect(states).toStrictEqual([
    {
      key: 'build/1',
      state: 'wanted',
      pool: null,
      ahead: null,
      limits: [],
      returned: null,
      returnedDetail: null,
      pausedUntil: null,
    },
  ]);
});

test('it names the reason and the detail of the newest return of a waiting run', () => {
  const states = collectWantedStates({
    item: 'bx-1',
    verdict: { kind: 'waiting' },
    runs: [
      buildMockStoredWantedRun({ item: 'bx-1', key: 'triage/1' }),
      buildMockStoredWantedRun({ item: 'bx-1', key: 'build/1' }),
    ],
    attempts: [],
    seatCounts: new Map(),
    policy: { limits: [], pools: [{ name: 'all' }] },
    backoffs: new Map(),
    now: 5000,
    returns: {
      'triage/1': { lostCount: 0, lastReason: 'not-now', lastDetail: 'the host is down' },
    },
  });

  expect(states).toStrictEqual([
    {
      key: 'triage/1',
      state: 'wanted',
      pool: 'all',
      ahead: 1,
      limits: [],
      returned: 'not-now',
      returnedDetail: 'the host is down',
      pausedUntil: null,
    },
    {
      key: 'build/1',
      state: 'wanted',
      pool: 'all',
      ahead: 0,
      limits: [],
      returned: null,
      returnedDetail: null,
      pausedUntil: null,
    },
  ]);
});

test('it lists each key of the item with an attempt open as going', () => {
  const states = collectWantedStates({
    item: 'bx-1',
    verdict: { kind: 'waiting' },
    runs: [],
    attempts: [
      buildMockStoredAttempt({ item: 'bx-1', key: 'build/1', pool: 'builds' }),
      buildMockStoredAttempt({ item: 'bx-2', key: 'build/1' }),
    ],
    seatCounts: new Map(),
    policy: { limits: [], pools: [] },
    backoffs: new Map(),
    now: 5000,
    returns: {},
  });

  expect(states).toStrictEqual([
    {
      key: 'build/1',
      state: 'going',
      pool: 'builds',
      ahead: null,
      limits: [],
      returned: null,
      returnedDetail: null,
      pausedUntil: null,
    },
  ]);
});

test('it names the reason of the newest return of a key with an attempt open again', () => {
  const states = collectWantedStates({
    item: 'bx-1',
    verdict: { kind: 'waiting' },
    runs: [],
    attempts: [buildMockStoredAttempt({ item: 'bx-1', key: 'build/1', pool: 'builds' })],
    seatCounts: new Map(),
    policy: { limits: [], pools: [] },
    backoffs: new Map(),
    now: 5000,
    returns: { 'build/1': { lostCount: 0, lastReason: 'not-now', lastDetail: 'the host is down' } },
  });

  expect(states).toStrictEqual([
    {
      key: 'build/1',
      state: 'going',
      pool: 'builds',
      ahead: null,
      limits: [],
      returned: 'not-now',
      returnedDetail: 'the host is down',
      pausedUntil: null,
    },
  ]);
});

test('it lists the key a hold verdict names as used up, with its newest return reason from the store', () => {
  const states = collectWantedStates({
    item: 'bx-1',
    verdict: { kind: 'hold', reason: 'returns used up', key: 'build/1' },
    runs: [],
    attempts: [],
    seatCounts: new Map(),
    policy: { limits: [], pools: [] },
    backoffs: new Map(),
    now: 5000,
    returns: { 'build/1': { lostCount: 10, lastReason: 'lost', lastDetail: null } },
  });

  expect(states).toStrictEqual([
    {
      key: 'build/1',
      state: 'used-up',
      pool: null,
      ahead: null,
      limits: [],
      returned: 'lost',
      returnedDetail: null,
      pausedUntil: null,
    },
  ]);
});

test('it gives a waiting run the end of its pool pause, with no return of its own', () => {
  const states = collectWantedStates({
    item: 'bx-1',
    verdict: { kind: 'waiting' },
    runs: [buildMockStoredWantedRun({ item: 'bx-1', key: 'build/1', pool: 'all' })],
    attempts: [],
    seatCounts: new Map(),
    policy: { limits: [], pools: [{ name: 'all' }] },
    backoffs: new Map([['all', { returns: 1, until: 5001 }]]),
    now: 5000,
    returns: {},
  });

  expect(states).toStrictEqual([
    {
      key: 'build/1',
      state: 'wanted',
      pool: 'all',
      ahead: 0,
      limits: [],
      returned: null,
      returnedDetail: null,
      pausedUntil: 5001,
    },
  ]);
});

test('it gives a waiting run no pause once the pause of its pool has ended', () => {
  const states = collectWantedStates({
    item: 'bx-1',
    verdict: { kind: 'waiting' },
    runs: [buildMockStoredWantedRun({ item: 'bx-1', key: 'build/1', pool: 'all' })],
    attempts: [],
    seatCounts: new Map(),
    policy: { limits: [], pools: [{ name: 'all' }] },
    backoffs: new Map([['all', { returns: 3, until: 5000 }]]),
    now: 5000,
    returns: {},
  });

  expect(states[0]?.pausedUntil).toBeNull();
});
