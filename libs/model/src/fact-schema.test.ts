import { expect, test } from 'bun:test';
import { factSchema } from './fact-schema.ts';

test.each([
  {
    sequence: 1,
    type: 'item.filed',
    item: 'item-1',
    at: '2026-03-01T09:00:00.000Z',
    version: 'version-hash-a',
    try: false,
    itemType: 'bug',
    flow: 'fix-bug',
    filedBy: { by: 'person', who: 'ada' },
    runsOn: 'live',
    copyOf: null,
  },
  {
    sequence: 2,
    type: 'item.filed',
    item: 'item-2',
    at: '2026-03-01T09:00:00.000Z',
    version: 'version-hash-a',
    try: true,
    itemType: 'bug',
    flow: 'fix-bug',
    filedBy: { by: 'flow', parent: 'item-1', trigger: 1 },
    runsOn: 'draft',
    copyOf: 'item-1',
  },
  {
    sequence: 3,
    type: 'item.edited',
    item: 'item-1',
    at: '2026-03-01T09:01:00.000Z',
    version: 'version-hash-a',
    try: false,
    changed: ['title', 'fields'],
  },
  {
    sequence: 4,
    type: 'item.held',
    item: 'item-1',
    at: '2026-03-01T09:02:00.000Z',
    version: 'version-hash-a',
    try: false,
    reason: 'attempts used up',
    key: 'build/1',
  },
  {
    sequence: 5,
    type: 'item.ended',
    item: 'item-1',
    at: '2026-03-01T09:03:00.000Z',
    version: 'version-hash-a',
    try: false,
    reason: 'merged',
    value: { pullRequest: 12 },
  },
  {
    sequence: 6,
    type: 'run.wanted',
    item: 'item-1',
    at: '2026-03-01T09:04:00.000Z',
    version: 'version-hash-a',
    try: false,
    run: { itemType: 'bug', flow: 'fix-bug', step: 'build', key: 'build/1' },
    trigger: 1,
    reads: [
      { key: 'plan/1', fact: 3 },
      { key: 'review/1', fact: null },
    ],
  },
  {
    sequence: 7,
    type: 'run.cancelled',
    item: 'item-1',
    at: '2026-03-01T09:05:00.000Z',
    version: 'version-hash-a',
    try: false,
    run: { itemType: 'bug', flow: 'fix-bug', step: 'build', key: 'build/1' },
    by: 'item-ended',
  },
  {
    sequence: 8,
    type: 'attempt.claimed',
    item: 'item-1',
    at: '2026-03-01T09:06:00.000Z',
    version: 'version-hash-a',
    try: false,
    attempt: {
      itemType: 'bug',
      flow: 'fix-bug',
      step: 'build',
      key: 'build/1',
      attemptId: 'attempt-1',
      attempt: 1,
    },
    with: {
      recipe: 'builder',
      recipeHash: 'recipe-hash-a',
      worker: 'agent',
      function: null,
      inputs: { 'prompts/build.md': 'file-hash-a' },
      input: { title: 'Fix the login button' },
    },
    seats: ['agents'],
    pool: 'default',
  },
  {
    sequence: 9,
    type: 'attempt.returned',
    item: 'item-1',
    at: '2026-03-01T09:07:00.000Z',
    version: 'version-hash-a',
    try: false,
    attempt: {
      itemType: 'bug',
      flow: 'fix-bug',
      step: 'build',
      key: 'build/1',
      attemptId: 'attempt-1',
      attempt: 1,
    },
    reason: 'not-now',
    detail: 'the host is down',
    usage: null,
  },
  {
    sequence: 10,
    type: 'attempt.started',
    item: 'item-1',
    at: '2026-03-01T09:08:00.000Z',
    version: 'version-hash-a',
    try: false,
    attempt: {
      itemType: 'bug',
      flow: 'fix-bug',
      step: 'build',
      key: 'build/1',
      attemptId: 'attempt-2',
      attempt: 2,
    },
    recorded: { startCommit: 'commit-a' },
  },
  {
    sequence: 11,
    type: 'attempt.settled',
    item: 'item-1',
    at: '2026-03-01T09:09:00.000Z',
    version: 'version-hash-a',
    try: false,
    attempt: {
      itemType: 'bug',
      flow: 'fix-bug',
      step: 'build',
      key: 'build/1',
      attemptId: 'attempt-2',
      attempt: 2,
    },
    how: { kind: 'done', outcome: 'built' },
    value: { branch: 'fix/login' },
    usage: {
      kind: 'reported',
      models: [
        {
          provider: 'example-provider',
          model: 'example-model',
          inputTokens: 1200,
          outputTokens: 300,
          cacheReadInputTokens: 800,
          cacheWriteInputTokens: 100,
        },
      ],
      cost: { usd: 0.42, basis: 'list-price' },
    },
    touched: ['github:pull_request:1001'],
  },
  {
    sequence: 12,
    type: 'report.sent',
    item: 'item-1',
    at: '2026-03-01T09:10:00.000Z',
    version: 'version-hash-a',
    try: false,
    key: 'ask/1',
    report: 'question',
    value: { text: 'Which branch?' },
    reporter: 'chat',
  },
  {
    sequence: 13,
    type: 'message.received',
    item: 'item-1',
    at: '2026-03-01T09:11:00.000Z',
    version: 'version-hash-a',
    try: false,
    name: 'answer',
    by: 'ada',
    value: 'main',
  },
  {
    sequence: 14,
    type: 'run.retried',
    item: 'item-1',
    at: '2026-03-01T09:12:00.000Z',
    version: 'version-hash-a',
    try: false,
    key: 'build/1',
    by: 'ada',
  },
  {
    sequence: 15,
    type: 'decision.recorded',
    item: 'item-1',
    at: '2026-03-01T09:13:00.000Z',
    version: 'version-hash-a',
    try: false,
    attempt: {
      itemType: 'bug',
      flow: 'fix-bug',
      step: 'build',
      key: 'build/1',
      attemptId: 'attempt-3',
      attempt: 3,
    },
    pool: 'default',
    waiting: 4,
    sortKey: [1, 'bug', true, null],
  },
  {
    sequence: 16,
    type: 'version.loaded',
    item: null,
    at: '2026-03-01T09:14:00.000Z',
    version: 'version-hash-b',
    try: false,
    commit: null,
    loadedAs: 'draft',
    recipes: { builder: 'recipe-hash-b' },
  },
  {
    sequence: 17,
    type: 'draft.put',
    item: null,
    at: '2026-03-01T09:15:00.000Z',
    version: 'version-hash-b',
    try: false,
    owner: 'ada',
    expiresAt: '2026-03-02T09:15:00.000Z',
  },
  {
    sequence: 18,
    type: 'draft.expired',
    item: null,
    at: '2026-03-02T09:15:00.000Z',
    version: 'version-hash-b',
    try: false,
  },
  {
    sequence: 19,
    type: 'call.refused',
    item: 'item-1',
    at: '2026-03-01T09:16:00.000Z',
    version: 'version-hash-a',
    try: false,
    name: 'item.send',
    caller: null,
    target: { item: 'item-1' },
    reason: 'no caller',
  },
])('it parses a valid $type fact', (fact) => {
  const result = factSchema.safeParse(fact);

  expect(result.data).toStrictEqual(fact);
});

test('it rejects a fact with a missing field', () => {
  const result = factSchema.safeParse({
    sequence: 1,
    type: 'item.filed',
    item: 'item-1',
    at: '2026-03-01T09:00:00.000Z',
    version: 'version-hash-a',
    try: false,
    itemType: 'bug',
    flow: 'fix-bug',
    filedBy: { by: 'person', who: 'ada' },
    copyOf: null,
  });

  expect(result.error?.issues).toPartiallyContain({ path: ['runsOn'] });
});

test('it rejects a fact with a missing envelope field', () => {
  const result = factSchema.safeParse({
    type: 'item.filed',
    item: 'item-1',
    at: '2026-03-01T09:00:00.000Z',
    version: 'version-hash-a',
    try: false,
    itemType: 'bug',
    flow: 'fix-bug',
    filedBy: { by: 'person', who: 'ada' },
    runsOn: 'live',
    copyOf: null,
  });

  expect(result.error?.issues).toPartiallyContain({ path: ['sequence'] });
});

test('it rejects a fact with a missing value', () => {
  const result = factSchema.safeParse({
    sequence: 5,
    type: 'item.ended',
    item: 'item-1',
    at: '2026-03-01T09:03:00.000Z',
    version: 'version-hash-a',
    try: false,
    reason: 'merged',
  });

  expect(result.error?.issues).toPartiallyContain({ path: ['value'] });
});

test('it rejects a fact whose value is undefined', () => {
  const result = factSchema.safeParse({
    sequence: 5,
    type: 'item.ended',
    item: 'item-1',
    at: '2026-03-01T09:03:00.000Z',
    version: 'version-hash-a',
    try: false,
    reason: 'merged',
    value: undefined,
  });

  expect(result.error?.issues).toPartiallyContain({ path: ['value'] });
});

test.each([
  { kind: 'failed', cause: 'tests failed' },
  { kind: 'timed-out' },
  { kind: 'cancelled' },
])('it rejects a $kind attempt.settled with a value other than null', (how) => {
  const result = factSchema.safeParse({
    sequence: 11,
    type: 'attempt.settled',
    item: 'item-1',
    at: '2026-03-01T09:09:00.000Z',
    version: 'version-hash-a',
    try: false,
    attempt: {
      itemType: 'bug',
      flow: 'fix-bug',
      step: 'build',
      key: 'build/1',
      attemptId: 'attempt-2',
      attempt: 2,
    },
    how,
    value: 'kept',
    usage: { kind: 'unavailable' },
    touched: [],
  });

  expect(result.error?.issues).toPartiallyContain({ path: ['value'] });
});

test('it rejects a text bag with a __proto__ key', () => {
  const result = factSchema.safeParse({
    sequence: 10,
    type: 'attempt.started',
    item: 'item-1',
    at: '2026-03-01T09:08:00.000Z',
    version: 'version-hash-a',
    try: false,
    attempt: {
      itemType: 'bug',
      flow: 'fix-bug',
      step: 'build',
      key: 'build/1',
      attemptId: 'attempt-2',
      attempt: 2,
    },
    recorded: Object.fromEntries([['__proto__', 'kept']]),
  });

  expect(result.error?.issues).toPartiallyContain({ path: ['recorded', '__proto__'] });
});

test('it rejects a runsOn outside live and draft', () => {
  const result = factSchema.safeParse({
    sequence: 1,
    type: 'item.filed',
    item: 'item-1',
    at: '2026-03-01T09:00:00.000Z',
    version: 'version-hash-a',
    try: false,
    itemType: 'bug',
    flow: 'fix-bug',
    filedBy: { by: 'person', who: 'ada' },
    runsOn: 'pinned',
    copyOf: null,
  });

  expect(result.error?.issues).toPartiallyContain({ path: ['runsOn'] });
});

test('it rejects an unknown fact type', () => {
  const result = factSchema.safeParse({
    sequence: 18,
    type: 'draft.deleted',
    item: null,
    at: '2026-03-02T09:15:00.000Z',
    version: 'version-hash-b',
    try: false,
  });

  expect(result.error?.issues).toPartiallyContain({ path: ['type'] });
});

test('it drops a field the fact type does not know', () => {
  const result = factSchema.safeParse({
    sequence: 18,
    type: 'draft.expired',
    item: null,
    at: '2026-03-02T09:15:00.000Z',
    version: 'version-hash-b',
    try: false,
    reason: 'unused',
  });

  expect(result.data).toStrictEqual({
    sequence: 18,
    type: 'draft.expired',
    item: null,
    at: '2026-03-02T09:15:00.000Z',
    version: 'version-hash-b',
    try: false,
  });
});
