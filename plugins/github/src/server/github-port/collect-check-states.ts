import type { CheckState } from '../types.ts';

export interface CheckRunRow {
  readonly id: number;

  // the GitHub App that ran the check, null when GitHub names none
  readonly appID: number | null;
  readonly name: string;
  readonly status: string;
  readonly conclusion: string | null;
}

export interface CommitStatusRow {
  readonly context: string;
  readonly state: string;
}

// the higher rank wins when two sources report one name
const stateRanks: Record<CheckState, number> = { success: 0, other: 1, pending: 2, failure: 3 };

// Within one App a rerun gets a higher id, so the highest id counts. Across Apps and commit
// statuses the worst state counts, so no green source hides a red one. GitHub lets a `neutral` or
// `skipped` run satisfy a required check.
export function collectCheckStates(
  checkRuns: readonly CheckRunRow[],
  statuses: readonly CommitStatusRow[],
): Record<string, CheckState> {
  const newest = new Map<string, CheckRunRow>();

  for (const run of checkRuns) {
    const key = `${String(run.appID)} ${run.name}`;
    const seen = newest.get(key);

    if (seen === undefined || run.id > seen.id) {
      newest.set(key, run);
    }
  }

  const readings = [
    ...statuses.map((status) => ({ name: status.context, state: pickStatusState(status.state) })),
    ...[...newest.values()].map((run) => ({ name: run.name, state: pickRunState(run) })),
  ];

  // a Map, because a plain object already holds inherited names such as `constructor`
  const states = new Map<string, CheckState>();

  for (const reading of readings) {
    const seen = states.get(reading.name);

    if (seen === undefined || stateRanks[reading.state] > stateRanks[seen]) {
      states.set(reading.name, reading.state);
    }
  }

  return Object.fromEntries(states);
}

const failedStates = new Set(['failure', 'error']);

function pickStatusState(state: string): CheckState {
  if (state === 'success') {
    return 'success';
  }

  if (failedStates.has(state)) {
    return 'failure';
  }

  return state === 'pending' ? 'pending' : 'other';
}

const passedConclusions = new Set(['success', 'neutral', 'skipped']);
const failedConclusions = new Set(['failure', 'timed_out', 'startup_failure']);

function pickRunState(run: CheckRunRow): CheckState {
  if (run.status !== 'completed') {
    return 'pending';
  }

  if (run.conclusion === null) {
    return 'other';
  }

  if (passedConclusions.has(run.conclusion)) {
    return 'success';
  }

  return failedConclusions.has(run.conclusion) ? 'failure' : 'other';
}
