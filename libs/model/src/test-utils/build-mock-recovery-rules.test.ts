import { expect, test } from 'bun:test';
import { buildMockRecoveryRules } from './build-mock-recovery-rules.ts';

test('it builds the defaults of the recovery block', () => {
  expect(buildMockRecoveryRules()).toStrictEqual({
    resume: { giveUpMinutes: 10, firstWaitSeconds: 5, maxWaitSeconds: 60, maxPerAttempt: 3 },
    hostUnavailable: { giveUpMinutes: 10, firstWaitSeconds: 5, maxWaitSeconds: 60 },
    capacity: { holdSeconds: 60 },
  });
});

test('it applies overrides on top of the defaults', () => {
  const rules = buildMockRecoveryRules({ resume: { maxPerAttempt: 1 } });

  expect(rules.resume).toStrictEqual({
    giveUpMinutes: 10,
    firstWaitSeconds: 5,
    maxWaitSeconds: 60,
    maxPerAttempt: 1,
  });
});
