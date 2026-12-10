import type { Usage } from '@boxxy/model';

export interface MockTokens {
  readonly inputTokens: number;
  readonly outputTokens: number;
}

// a reported usage of one model, with no cache tokens and no price
export function buildMockUsage(tokens: Partial<MockTokens> = {}): Usage {
  return {
    kind: 'reported',
    models: [
      {
        provider: 'anthropic',
        model: 'claude-test',
        inputTokens: tokens.inputTokens ?? 100,
        outputTokens: tokens.outputTokens ?? 10,
        cacheReadInputTokens: 0,
        cacheWriteInputTokens: 0,
      },
    ],
    cost: null,
  };
}
