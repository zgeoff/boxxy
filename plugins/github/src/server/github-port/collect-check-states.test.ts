import { expect, test } from 'bun:test';
import { collectCheckStates } from './collect-check-states.ts';

test.each([
  ['queued', null, 'pending'],
  ['in_progress', null, 'pending'],
  ['completed', 'success', 'success'],
  ['completed', 'failure', 'failure'],
  ['completed', 'timed_out', 'failure'],
  ['completed', 'startup_failure', 'failure'],
  ['completed', 'cancelled', 'other'],
  ['completed', 'skipped', 'success'],
  ['completed', 'neutral', 'success'],
] as const)(
  'it reads a check run with status %s and conclusion %s as %s',
  (status, conclusion, expected) => {
    const states = collectCheckStates(
      [{ id: 1, appID: 15_368, name: 'pr / checks', status, conclusion }],
      [],
    );

    expect(states).toStrictEqual({ 'pr / checks': expected });
  },
);

test('it reads a red check run named after an inherited property as failure', () => {
  const states = collectCheckStates(
    [{ id: 1, appID: 15_368, name: 'constructor', status: 'completed', conclusion: 'failure' }],
    [],
  );

  expect(states).toStrictEqual(Object.fromEntries([['constructor', 'failure']]));
});

test.each([
  ['success', 'success'],
  ['failure', 'failure'],
  ['error', 'failure'],
  ['pending', 'pending'],
] as const)('it reads a commit status in state %s as %s', (state, expected) => {
  const states = collectCheckStates([], [{ context: 'deploy/preview', state }]);

  expect(states).toStrictEqual({ 'deploy/preview': expected });
});

test('it reads the run with the highest id of a name, in any order', () => {
  const states = collectCheckStates(
    [
      { id: 9, appID: 15_368, name: 'verify / gate', status: 'completed', conclusion: 'failure' },
      { id: 3, appID: 15_368, name: 'verify / gate', status: 'completed', conclusion: 'success' },
    ],
    [],
  );

  expect(states).toStrictEqual({ 'verify / gate': 'failure' });
});

test.each([
  ['success', 'failure', 'failure'],
  ['failure', 'success', 'failure'],
  ['success', 'pending', 'pending'],
  ['success', 'success', 'success'],
] as const)(
  'it reads a check run in %s beside a commit status in %s of the same name as %s',
  (conclusion, state, expected) => {
    const states = collectCheckStates(
      [{ id: 1, appID: 15_368, name: 'pr / checks', status: 'completed', conclusion }],
      [{ context: 'pr / checks', state }],
    );

    expect(states).toStrictEqual({ 'pr / checks': expected });
  },
);

test('it reads a red run of one App over a newer green run of another App with the same name', () => {
  const states = collectCheckStates(
    [
      { id: 4, appID: 15_368, name: 'ci', status: 'completed', conclusion: 'failure' },
      { id: 8, appID: 90_210, name: 'ci', status: 'completed', conclusion: 'success' },
    ],
    [],
  );

  expect(states).toStrictEqual({ ci: 'failure' });
});
