import type { RecoveryRules } from '../rules/types.ts';

// The defaults of the rules file's `recovery` block.
export function buildMockRecoveryRules(
  overrides: {
    readonly resume?: Partial<RecoveryRules['resume']>;
    readonly hostUnavailable?: Partial<RecoveryRules['hostUnavailable']>;
    readonly capacity?: Partial<RecoveryRules['capacity']>;
  } = {},
): RecoveryRules {
  return {
    resume: {
      giveUpMinutes: 10,
      firstWaitSeconds: 5,
      maxWaitSeconds: 60,
      maxPerAttempt: 3,
      ...overrides.resume,
    },
    hostUnavailable: {
      giveUpMinutes: 10,
      firstWaitSeconds: 5,
      maxWaitSeconds: 60,
      ...overrides.hostUnavailable,
    },
    capacity: { holdSeconds: 60, ...overrides.capacity },
  };
}
