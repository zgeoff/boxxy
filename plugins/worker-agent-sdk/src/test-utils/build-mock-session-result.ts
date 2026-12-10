import type { SessionResult } from '../server/types.ts';

type SuccessResult = Extract<SessionResult, { readonly subtype: 'success' }>;

// A result the SDK gives when the agent's turn ended with a value that fits the outcome schema.
export function buildMockSessionResult(overrides: Partial<SuccessResult> = {}): SuccessResult {
  return {
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: 'Opened the pull request.',
    structured_output: {
      result: { outcome: 'opened', value: { repo: 'acme/widgets', number: 7 } },
    },
    total_cost_usd: 0.42,
    session_id: '6f1c2a9e-4b7d-4e2a-9c1f-3d5e8a7b2c10',
    modelUsage: {
      'claude-sonnet-4-5': {
        inputTokens: 1200,
        outputTokens: 300,
        cacheReadInputTokens: 5000,
        cacheCreationInputTokens: 800,
      },
    },
    ...overrides,
  };
}
