import { expect, test } from 'bun:test';
import { buildTryComparison } from './build-try-comparison.ts';

test('it shows both inputs, both outcomes, the paths that differ, both usages and both run times', () => {
  const attempt = { itemType: 'essay', flow: 'essay', step: 'draft', key: 'draft/1', attempt: 1 };
  const envelope = { version: 'v-1', sequence: 1 } as const;

  const ranWith = {
    recipe: 'draft-v1',
    recipeHash: 'r-hash-1',
    worker: 'writer',
    function: null,
    inputs: {},
  };

  const reported = {
    kind: 'reported',
    models: [
      {
        provider: 'anthropic',
        model: 'model-a',
        inputTokens: 412_000,
        outputTokens: 18_300,
        cacheReadInputTokens: 0,
        cacheWriteInputTokens: 0,
      },
    ],
    cost: null,
  } as const;

  const comparison = buildTryComparison(
    [
      {
        ...envelope,
        type: 'attempt.claimed',
        item: 'try/t_91c2',
        try: true,
        at: '2026-12-08T09:00:00.000Z',
        attempt: { ...attempt, attemptId: 'at_try' },
        with: { ...ranWith, input: { topic: 'Tides at dusk' } },
        seats: [],
        pool: 'all',
      },
      {
        ...envelope,
        type: 'attempt.started',
        item: 'try/t_91c2',
        try: true,
        at: '2026-12-08T09:00:00.000Z',
        attempt: { ...attempt, attemptId: 'at_try' },
        recorded: {},
      },
      {
        ...envelope,
        type: 'attempt.settled',
        item: 'try/t_91c2',
        try: true,
        at: '2026-12-08T09:00:15.000Z',
        attempt: { ...attempt, attemptId: 'at_try' },
        how: { kind: 'done', outcome: 'drafted' },
        value: { text: 'Tides rise.', words: 2 },
        usage: reported,
        touched: [],
      },
    ],
    [
      {
        ...envelope,
        type: 'attempt.claimed',
        item: 'essay-1',
        try: false,
        at: '2026-12-01T09:00:00.000Z',
        attempt: { ...attempt, attemptId: 'at_past' },
        with: { ...ranWith, input: { topic: 'Tides' } },
        seats: [],
        pool: 'all',
      },
      {
        ...envelope,
        type: 'attempt.started',
        item: 'essay-1',
        try: false,
        at: '2026-12-01T09:00:00.000Z',
        attempt: { ...attempt, attemptId: 'at_past' },
        recorded: {},
      },
      {
        ...envelope,
        type: 'attempt.settled',
        item: 'essay-1',
        try: false,
        at: '2026-12-01T09:00:45.000Z',
        attempt: { ...attempt, attemptId: 'at_past' },
        how: { kind: 'done', outcome: 'drafted' },
        value: { text: 'Tides fall.', words: 2 },
        usage: { kind: 'unavailable' },
        touched: [],
      },
    ],
  );

  expect(comparison).toStrictEqual({
    settled: [
      {
        key: 'draft/1',
        input: { topic: 'Tides at dusk' },
        outcome: 'drafted',
        usage: reported,
        minutes: 0.25,
      },
    ],
    compared: [
      {
        key: 'draft/1',
        past: {
          input: { topic: 'Tides' },
          outcome: 'drafted',
          usage: { kind: 'unavailable' },
          minutes: 0.75,
        },
        valueDiff: ['text'],
      },
    ],
  });
});

test('it gives a failed run its end as its outcome, and compares no key the past item never settled', () => {
  const attempt = {
    itemType: 'essay',
    flow: 'essay',
    step: 'outline',
    key: 'outline/1',
    attempt: 1,
  };

  const comparison = buildTryComparison(
    [
      {
        type: 'attempt.settled',
        sequence: 4,
        version: 'v-1',
        item: 'try/t_91c2',
        try: true,
        at: '2026-12-08T09:00:30.000Z',
        attempt: { ...attempt, attemptId: 'at_try' },
        how: { kind: 'failed', cause: 'the outline ran past its word limit' },
        value: null,
        usage: { kind: 'unavailable' },
        touched: [],
      },
    ],
    [],
  );

  expect(comparison).toStrictEqual({
    settled: [
      {
        key: 'outline/1',
        input: null,
        outcome: 'failed',
        usage: { kind: 'unavailable' },
        minutes: 0,
      },
    ],
    compared: [],
  });
});
