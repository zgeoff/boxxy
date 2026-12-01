import { expect, test } from 'bun:test';
import type { CheckReading } from '@boxxy/model';
import { collectCheckStates } from './collect-check-states.ts';

test('it keeps the state of each check run and each commit status that no build cited', () => {
  const checks = new Map<string, CheckReading>([
    ['pr / checks', { state: 'success', source: 'check-run' }],
    ['deploy / preview', { state: 'pending', source: 'commit-status' }],
  ]);

  expect(collectCheckStates(checks, [])).toStrictEqual(
    new Map([
      ['pr / checks', 'success'],
      ['deploy / preview', 'pending'],
    ]),
  );
});

test('it reads a commit status of a cited name as no run, and keeps a cited check run', () => {
  const checks = new Map<string, CheckReading>([
    ['ci / vm-boot', { state: 'success', source: 'commit-status' }],
    ['ci / arm-boot', { state: 'failure', source: 'check-run' }],
  ]);

  expect(collectCheckStates(checks, ['ci / vm-boot', 'ci / arm-boot'])).toStrictEqual(
    new Map([['ci / arm-boot', 'failure']]),
  );
});
