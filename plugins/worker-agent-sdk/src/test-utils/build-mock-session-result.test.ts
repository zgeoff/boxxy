import { expect, test } from 'bun:test';
import { buildMockSessionResult } from './build-mock-session-result.ts';

test('it builds a success result with the overrides given', () => {
  expect(buildMockSessionResult({ total_cost_usd: 1.5 })).toStrictEqual({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: 'Opened the pull request.',
    structured_output: {
      result: { outcome: 'opened', value: { repo: 'acme/widgets', number: 7 } },
    },
    total_cost_usd: 1.5,
    session_id: '6f1c2a9e-4b7d-4e2a-9c1f-3d5e8a7b2c10',
    modelUsage: {
      'claude-sonnet-4-5': {
        inputTokens: 1200,
        outputTokens: 300,
        cacheReadInputTokens: 5000,
        cacheCreationInputTokens: 800,
      },
    },
  });
});
