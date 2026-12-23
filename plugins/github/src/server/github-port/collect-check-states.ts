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

  // the branch it ran for, null when GitHub names none; pull requests can share a head
  readonly branch: string | null;

  // the repo of that branch, null when GitHub names none; two forks can share a branch name
  readonly branchRepoID: number | null;

  // counts up with each run of the workflow, and a rerun keeps its number
  readonly runNumber: number;
}

// the higher rank wins when two sources report one name
const stateRanks: Record<CheckState, number> = { success: 0, other: 1, pending: 2, failure: 3 };

// GitHub reads only these events' workflow runs for the checks of a pull request. A run of any other,
// such as one a person started by hand, counts only when none of these reports the name.
const pullRequestEvents = new Set([
  'push',
  'pull_request',
  'pull_request_review',
  'pull_request_target',
  'deployment',
  'deployment_status',
]);

// A run counts until the same event starts its workflow again for the same branch, and the newer run
// reports the name too. The worst state that counts wins, so no green run hides a red one. GitHub lets a `neutral`
// or `skipped` run satisfy a required check.
export function collectCheckStates(
  checkRuns: readonly CheckRunRow[],
  statuses: readonly CommitStatusRow[],
  workflowRuns: readonly WorkflowRunRow[],
): Record<string, CheckState> {
  const workflows = new Map(workflowRuns.map((run) => [run.suiteID, run]));

  const findWorkflow = (run: CheckRunRow): WorkflowRunRow | undefined =>
    run.suiteID === null ? undefined : workflows.get(run.suiteID);

  const isLeftOut = (run: CheckRunRow): boolean => {
    const workflow = findWorkflow(run);

    return workflow !== undefined && !pullRequestEvents.has(workflow.event);
  };

  const read = new Set(checkRuns.filter((run) => !isLeftOut(run)).map((run) => run.name));

  const eligible = checkRuns.filter((run) => !isLeftOut(run) || !read.has(run.name));

  const toKey = (run: CheckRunRow): string => {
    const workflow = findWorkflow(run);

    return JSON.stringify([
      run.appID,
      run.name,
      workflow === undefined
        ? run.suiteID
        : [workflow.workflowID, workflow.event, workflow.branch, workflow.branchRepoID],
    ]);
  };

  // a rerun of an older run gets a higher check ID, so the workflow's run number decides first
  const isNewer = (run: CheckRunRow, seen: CheckRunRow): boolean => {
    const later = (findWorkflow(run)?.runNumber ?? 0) - (findWorkflow(seen)?.runNumber ?? 0);

    return later === 0 ? run.id > seen.id : later > 0;
  };

  const newest = new Map<string, CheckRunRow>();

  for (const run of eligible) {
    const seen = newest.get(toKey(run));

    if (seen === undefined || isNewer(run, seen)) {
      newest.set(toKey(run), run);
    }
  }

  const counted = eligible.filter((run) => newest.get(toKey(run))?.suiteID === run.suiteID);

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
