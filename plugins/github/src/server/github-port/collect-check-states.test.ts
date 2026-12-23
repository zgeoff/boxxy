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
      [{ id: 1, appID: 15_368, suiteID: 70, name: 'pr / checks', status, conclusion }],
      [],
      [],
    );

    expect(states).toStrictEqual({ 'pr / checks': expected });
  },
);

test('it reads a red check run named after an inherited property as failure', () => {
  const states = collectCheckStates(
    [
      {
        id: 1,
        appID: 15_368,
        suiteID: 70,
        name: 'constructor',
        status: 'completed',
        conclusion: 'failure',
      },
    ],
    [],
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
  const states = collectCheckStates([], [{ context: 'deploy/preview', state }], []);

  expect(states).toStrictEqual({ 'deploy/preview': expected });
});

test.each([
  ['failure', 'success', 'failure'],
  ['cancelled', 'success', 'other'],
] as const)(
  'it reads two runs of one name in one suite, %s and %s, as %s',
  (older, newer, expected) => {
    const states = collectCheckStates(
      [
        {
          id: 3,
          appID: 15_368,
          suiteID: 70,
          name: 'verify / gate',
          status: 'completed',
          conclusion: older,
        },
        {
          id: 9,
          appID: 15_368,
          suiteID: 70,
          name: 'verify / gate',
          status: 'completed',
          conclusion: newer,
        },
      ],
      [],
      [],
    );

    expect(states).toStrictEqual({ 'verify / gate': expected });
  },
);

test.each([
  { runs: 'of one workflow', green: {}, expected: 'success' },
  { runs: 'of two workflows', green: { workflowID: 8 }, expected: 'failure' },
  { runs: 'of two events', green: { event: 'pull_request' }, expected: 'failure' },
  { runs: 'of two branches', green: { branch: 'release' }, expected: 'failure' },
  { runs: 'of two forks', green: { branchRepoID: 302 }, expected: 'failure' },
  { runs: 'that reran an older run', green: { runNumber: 1 }, expected: 'failure' },
] as const)('it reads an older red run and a newer green run $runs as $expected', (row) => {
  const states = collectCheckStates(
    [
      {
        id: 9,
        appID: 15_368,
        suiteID: 71,
        name: 'test',
        status: 'completed',
        conclusion: 'success',
      },
      {
        id: 3,
        appID: 15_368,
        suiteID: 70,
        name: 'test',
        status: 'completed',
        conclusion: 'failure',
      },
    ],
    [],
    [
      {
        suiteID: 70,
        workflowID: 7,
        event: 'push',
        branch: 'polish',
        branchRepoID: 301,
        runNumber: 2,
      },
      {
        suiteID: 71,
        workflowID: 7,
        event: 'push',
        branch: 'polish',
        branchRepoID: 301,
        runNumber: 3,
        ...row.green,
      },
    ],
  );

  expect(states).toStrictEqual({ test: row.expected });
});

test.each([
  { manual: 'failure', automatic: 'success', expected: 'success' },
  { manual: 'success', automatic: 'failure', expected: 'failure' },
] as const)(
  'it reads a $automatic run of a pull request beside a newer manual run in $manual as $expected',
  (row) => {
    const states = collectCheckStates(
      [
        {
          id: 3,
          appID: 15_368,
          suiteID: 70,
          name: 'test',
          status: 'completed',
          conclusion: row.automatic,
        },
        {
          id: 9,
          appID: 15_368,
          suiteID: 71,
          name: 'test',
          status: 'completed',
          conclusion: row.manual,
        },
      ],
      [],
      [
        {
          suiteID: 70,
          workflowID: 7,
          event: 'pull_request',
          branch: 'polish',
          branchRepoID: 301,
          runNumber: 2,
        },
        {
          suiteID: 71,
          workflowID: 7,
          event: 'workflow_dispatch',
          branch: 'polish',
          branchRepoID: 301,
          runNumber: 3,
        },
      ],
    );

    expect(states).toStrictEqual({ test: row.expected });
  },
);

test('it reads a red manual run as failure when no other run reports the name', () => {
  const states = collectCheckStates(
    [
      {
        id: 3,
        appID: 15_368,
        suiteID: 70,
        name: 'test',
        status: 'completed',
        conclusion: 'failure',
      },
    ],
    [],
    [
      {
        suiteID: 70,
        workflowID: 7,
        event: 'workflow_dispatch',
        branch: 'polish',
        branchRepoID: 301,
        runNumber: 2,
      },
    ],
  );

  expect(states).toStrictEqual({ test: 'failure' });
});

test('it reads a red run of a suite with no known workflow over a newer green run as failure', () => {
  const states = collectCheckStates(
    [
      {
        id: 3,
        appID: 15_368,
        suiteID: 70,
        name: 'test',
        status: 'completed',
        conclusion: 'failure',
      },
      {
        id: 9,
        appID: 15_368,
        suiteID: 71,
        name: 'test',
        status: 'completed',
        conclusion: 'success',
      },
    ],
    [],
    [],
  );

  expect(states).toStrictEqual({ test: 'failure' });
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
      [{ id: 1, appID: 15_368, suiteID: 70, name: 'pr / checks', status: 'completed', conclusion }],
      [{ context: 'pr / checks', state }],
      [],
    );

    expect(states).toStrictEqual({ 'pr / checks': expected });
  },
);

test('it reads a red run of one App over a newer green run of another App with the same name', () => {
  const states = collectCheckStates(
    [
      { id: 4, appID: 15_368, suiteID: 70, name: 'ci', status: 'completed', conclusion: 'failure' },
      { id: 8, appID: 90_210, suiteID: 71, name: 'ci', status: 'completed', conclusion: 'success' },
    ],
    [],
    [],
  );

  expect(states).toStrictEqual({ ci: 'failure' });
});
