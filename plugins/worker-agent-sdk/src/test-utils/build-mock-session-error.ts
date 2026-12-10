import type { SessionResult } from '../server/types.ts';

type ErrorResult = Exclude<SessionResult, { readonly subtype: 'success' }>;

// A result the SDK gives when the agent's turn stopped early.
export function buildMockSessionError(overrides: Partial<ErrorResult> = {}): ErrorResult {
  return {
    type: 'result',
    subtype: 'error_during_execution',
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
    ...overrides,
  };
}
