import { expect, test } from 'bun:test';
import { buildMockSessionError } from './build-mock-session-error.ts';

test('it builds an error result with the overrides given', () => {
  expect(buildMockSessionError({ subtype: 'error_max_turns' })).toStrictEqual({
    type: 'result',
    subtype: 'error_max_turns',
    is_error: true,
    errors: ['the tool call failed'],
    total_cost_usd: 0.1,
    session_id: '6f1c2a9e-4b7d-4e2a-9c1f-3d5e8a7b2c10',
    modelUsage: {
      'claude-sonnet-4-5': {
        inputTokens: 400,
        outputTokens: 50,
        cacheReadInputTokens: 0,
        cacheCreationInputTokens: 0,
      },
    },
  });
});
