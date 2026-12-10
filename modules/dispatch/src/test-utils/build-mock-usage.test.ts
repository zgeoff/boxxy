import { expect, test } from 'bun:test';
import { buildMockUsage } from './build-mock-usage.ts';

test('it builds a reported usage of one model with the tokens given', () => {
  expect(buildMockUsage({ inputTokens: 7, outputTokens: 3 })).toStrictEqual({
    kind: 'reported',
    models: [
      {
        provider: 'anthropic',
        model: 'claude-test',
        inputTokens: 7,
        outputTokens: 3,
        cacheReadInputTokens: 0,
        cacheWriteInputTokens: 0,
      },
    ],
    cost: null,
  });
});
