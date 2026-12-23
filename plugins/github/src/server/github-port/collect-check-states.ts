import type { CheckState } from '../types.ts';

export interface CheckRunRow {
  readonly id: number;

  // the GitHub App that ran the check, null when GitHub names none
  readonly appID: number | null;

  // null when GitHub names none; each run of a workflow gets a check suite of its own
  readonly suiteID: number | null;
  readonly name: string;
  readonly status: string;
  readonly conclusion: string | null;
}

export interface CommitStatusRow {
  readonly context: string;
  readonly state: string;
}

export interface WorkflowRunRow {
  readonly suiteID: number;
  readonly workflowID: number;

  // what started the workflow, such as `push`
  readonly event: string;
}

// the higher rank wins when two sources report one name
const stateRanks: Record<CheckState, number> = { success: 0, other: 1, pending: 2, failure: 3 };

// A run counts until the same event starts its workflow again and the newer run reports the name
// too. The worst state that counts wins, so no green run hides a red one. GitHub lets a `neutral`
// or `skipped` run satisfy a required check.
export function collectCheckStates(
  checkRuns: readonly CheckRunRow[],
  statuses: readonly CommitStatusRow[],
  workflowRuns: readonly WorkflowRunRow[],
): Record<string, CheckState> {
  const workflows = new Map(
    workflowRuns.map((run) => [run.suiteID, `${run.workflowID} ${run.event}`]),
  );

  const toKey = (run: CheckRunRow): string =>
    JSON.stringify([
      run.appID,
      run.name,
      run.suiteID === null ? null : (workflows.get(run.suiteID) ?? run.suiteID),
    ]);

  const newest = new Map<string, CheckRunRow>();

  for (const run of checkRuns) {
    const seen = newest.get(toKey(run));

    if (seen === undefined || run.id > seen.id) {
      newest.set(toKey(run), run);
    }
  }

  const counted = checkRuns.filter((run) => newest.get(toKey(run))?.suiteID === run.suiteID);

  const readings = [
    ...statuses.map((status) => ({ name: status.context, state: pickStatusState(status.state) })),
    ...counted.map((run) => ({ name: run.name, state: pickRunState(run) })),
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
