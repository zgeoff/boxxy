import { expect, test } from 'bun:test';
import { buildMockSessionError } from '../test-utils/build-mock-session-error.ts';
import { buildMockSessionResult } from '../test-utils/build-mock-session-result.ts';
import { pickResultReading } from './pick-result-reading.ts';

test("it reads a success result's structured output as the step's outcome, with usage by model", () => {
  const result = buildMockSessionResult({
    structured_output: {
      result: { outcome: 'opened', value: { repo: 'acme/widgets', number: 7 } },
    },
    total_cost_usd: 0.42,
    modelUsage: {
      'claude-sonnet-4-5': {
        inputTokens: 1200,
        outputTokens: 300,
        cacheReadInputTokens: 5000,
        cacheCreationInputTokens: 800,
      },
      'claude-haiku-4-5': {
        inputTokens: 90,
        outputTokens: 10,
        cacheReadInputTokens: 0,
        cacheCreationInputTokens: 0,
      },
    },
  });

  expect(pickResultReading(result, { models: {}, costUSD: 0 })).toStrictEqual({
    kind: 'done',
    outcome: 'opened',
    value: { repo: 'acme/widgets', number: 7 },
    usage: {
      kind: 'reported',
      models: [
        {
          provider: 'anthropic',
          model: 'claude-sonnet-4-5',
          inputTokens: 7000,
          outputTokens: 300,
          cacheReadInputTokens: 5000,
          cacheWriteInputTokens: 800,
        },
        {
          provider: 'anthropic',
          model: 'claude-haiku-4-5',
          inputTokens: 90,
          outputTokens: 10,
          cacheReadInputTokens: 0,
          cacheWriteInputTokens: 0,
        },
      ],
      cost: { usd: 0.42, basis: 'list-price' },
    },
  });
});

test("it reports a resumed session's totals less those it started from, and leaves out a model it no longer called", () => {
  const result = buildMockSessionResult({
    total_cost_usd: 0.75,
    modelUsage: {
      'claude-sonnet-4-5': {
        inputTokens: 1500,
        outputTokens: 400,
        cacheReadInputTokens: 6000,
        cacheCreationInputTokens: 900,
      },
      'claude-haiku-4-5': {
        inputTokens: 90,
        outputTokens: 10,
        cacheReadInputTokens: 0,
        cacheCreationInputTokens: 0,
      },
    },
  });

  const before = {
    models: {
      'claude-sonnet-4-5': {
        inputTokens: 1200,
        outputTokens: 300,
        cacheReadInputTokens: 5000,
        cacheCreationInputTokens: 800,
      },
      'claude-haiku-4-5': {
        inputTokens: 90,
        outputTokens: 10,
        cacheReadInputTokens: 0,
        cacheCreationInputTokens: 0,
      },
    },
    costUSD: 0.5,
  };

  expect(pickResultReading(result, before)).toMatchObject({
    usage: {
      kind: 'reported',
      models: [
        {
          provider: 'anthropic',
          model: 'claude-sonnet-4-5',
          inputTokens: 1400,
          outputTokens: 100,
          cacheReadInputTokens: 1000,
          cacheWriteInputTokens: 100,
        },
      ],
      cost: { usd: 0.25, basis: 'list-price' },
    },
  });
});

test.each([
  "You've hit your limit · resets 5pm",
  "You've reached your weekly usage limit",
  "You're out of usage credits",
])('it reads an error result that says "%s" as not-now, with its text', (message) => {
  const result = buildMockSessionResult({ is_error: true, result: message });

  expect(pickResultReading(result, { models: {}, costUSD: 0 })).toStrictEqual({
    kind: 'not-now',
    reason: `usage limit: ${message}`,
    usage: expect.objectContaining({ kind: 'reported' }),
  });
});

test('it reads usage as unavailable when a resumed result reports less than the session had spent', () => {
  const result = buildMockSessionError({ total_cost_usd: 0, modelUsage: {} });

  const before = {
    models: {
      'claude-sonnet-4-5': {
        inputTokens: 1000,
        outputTokens: 200,
        cacheReadInputTokens: 0,
        cacheCreationInputTokens: 0,
      },
    },
    costUSD: 0.5,
  };

  expect(pickResultReading(result, before)).toStrictEqual({
    kind: 'failed',
    reason: 'error_during_execution: the tool call failed',
    usage: { kind: 'unavailable' },
  });
});

test('it fails an error result that names no usage limit as an agent error', () => {
  const result = buildMockSessionResult({ is_error: true, result: 'API Error: 500 overloaded' });

  expect(pickResultReading(result, { models: {}, costUSD: 0 })).toMatchObject({
    kind: 'failed',
    reason: 'API Error: 500 overloaded',
  });
});

test('it fails a success result with no structured output', () => {
  const result = buildMockSessionResult({ structured_output: undefined });

  expect(pickResultReading(result, { models: {}, costUSD: 0 })).toMatchObject({
    kind: 'failed',
    reason: 'the agent ended with no structured output',
  });
});

test.each([
  {
    subtype: 'error_max_structured_output_retries' as const,
    reason: "the agent's output missed the outcome schema on every retry",
  },
  { subtype: 'error_max_turns' as const, reason: 'error_max_turns: the tool call failed' },
])('it fails an attempt whose result is $subtype', (row) => {
  const result = buildMockSessionError({ subtype: row.subtype });

  expect(pickResultReading(result, { models: {}, costUSD: 0 })).toMatchObject({
    kind: 'failed',
    reason: row.reason,
  });
});
