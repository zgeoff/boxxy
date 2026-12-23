import { toSettledResult } from '@zgeoff/std';
import type { Mergeable, PullRequestReading, PullRequestRef, Unreadable } from '../types.ts';
import { collectCheckStates } from './collect-check-states.ts';
import type { CheckRunRow, CommitStatusRow, WorkflowRunRow } from './collect-check-states.ts';
import { collectRequiredChecks } from './collect-required-checks.ts';
import { githubLimits } from './constants.ts';
import type { GithubClient } from './create-github-client.ts';
import { GithubError } from './github-error.ts';
import { githubSchemas } from './github-schemas.ts';
import { toBranchPath } from './to-branch-path.ts';

// Reads the pull request, and for an open one at every head in `heads` the checks at its head and
// the checks its base branch requires, which join the ones `checks` names. A merged pull request is
// one with a merge time; GitHub reports it as `closed`.
export async function readPullRequest(
  client: GithubClient,
  ref: PullRequestRef,
  heads: readonly string[],
  checks: readonly string[],
): Promise<PullRequestReading | Unreadable> {
  const pullRequest = await client.readJson(
    `/repos/${ref.repo}/pulls/${ref.number}`,
    githubSchemas.pullRequest,
  );

  if (pullRequest === null) {
    return { kind: 'unreadable', reason: `GitHub holds no pull request ${ref.repo}#${ref.number}` };
  }

  const read = {
    kind: 'read',
    githubID: pullRequest.id,
    title: pullRequest.title,
    head: pullRequest.head.sha,
  } as const;

  if (pullRequest.merged_at !== null && pullRequest.merge_commit_sha !== null) {
    return { ...read, state: 'merged', mergeCommit: pullRequest.merge_commit_sha };
  }

  if (pullRequest.state === 'closed') {
    return { ...read, state: 'closed' };
  }

  if (!heads.every((head) => head === read.head)) {
    return { ...read, state: 'moved' };
  }

  const [checkRuns, statuses, baseRequired] = await Promise.all([
    readCheckRuns(client, ref.repo, read.head),
    readStatuses(client, ref.repo, read.head),
    readRequiredChecks(client, ref.repo, pullRequest.base.ref),
  ]);

  // which run is newer can't change a conflict
  const isUnsure =
    pullRequest.mergeable !== false &&
    [...checks, ...baseRequired].some((name) => canChange(checkRuns, statuses, name));

  const workflowRuns = isUnsure ? await readWorkflowRuns(client, ref.repo, read.head) : [];

  if (!Array.isArray(workflowRuns)) {
    return workflowRuns;
  }

  return {
    ...read,
    state: 'open',
    mergeable: pickMergeable(pullRequest.mergeable),
    checks: collectCheckStates(checkRuns, statuses, workflowRuns),
    baseRequired,
  };
}

const maxCheckRows = githubLimits.maxCheckPages * githubLimits.pageSize;

// Both endpoints wrap each page in an object with the total, so the array pager can't read them. A
// head with more rows than the pages hold throws, because an unread row can be a red check.
async function readCheckRuns(
  client: GithubClient,
  repo: string,
  head: string,
): Promise<CheckRunRow[]> {
  const path = `/repos/${repo}/commits/${head}/check-runs`;
  const runs: CheckRunRow[] = [];

  for (let page = 1; page <= githubLimits.maxCheckPages; page += 1) {
    const query = `filter=latest&per_page=${githubLimits.pageSize}&page=${page}`;

    const answer = await client.readJson(`${path}?${query}`, githubSchemas.checkRunPage);

    if (answer === null) {
      throw new GithubError(`GitHub did not find GET ${path}`, 404);
    }

    runs.push(
      ...answer.check_runs.map((run) => ({
        id: run.id,
        appID: run.app?.id ?? null,
        suiteID: run.check_suite?.id ?? null,
        name: run.name,
        status: run.status,
        conclusion: run.conclusion,
      })),
    );

    if (answer.check_runs.length < githubLimits.pageSize || runs.length >= answer.total_count) {
      return runs;
    }
  }

  throw new GithubError(`GitHub gave more than ${maxCheckRows} check runs for GET ${path}`, null);
}

async function readStatuses(
  client: GithubClient,
  repo: string,
  head: string,
): Promise<CommitStatusRow[]> {
  const path = `/repos/${repo}/commits/${head}/status`;
  const statuses: CommitStatusRow[] = [];

  for (let page = 1; page <= githubLimits.maxCheckPages; page += 1) {
    const query = `per_page=${githubLimits.pageSize}&page=${page}`;

    const answer = await client.readJson(`${path}?${query}`, githubSchemas.combinedStatus);

    if (answer === null) {
      throw new GithubError(`GitHub did not find GET ${path}`, 404);
    }

    statuses.push(...answer.statuses);

    if (answer.statuses.length < githubLimits.pageSize || statuses.length >= answer.total_count) {
      return statuses;
    }
  }

  throw new GithubError(`GitHub gave more than ${maxCheckRows} statuses for GET ${path}`, null);
}

// GitHub answers the rules of any branch name, even one that does not exist, so the branch read
// is what makes a missing branch throw.
async function readRequiredChecks(
  client: GithubClient,
  repo: string,
  branch: string,
): Promise<readonly string[]> {
  const encoded = toBranchPath(branch);
  const branchPath = `/repos/${repo}/branches/${encoded}`;
  const rulesPath = `/repos/${repo}/rules/branches/${encoded}`;
  const maxRules = githubLimits.maxRulePages * githubLimits.pageSize;

  // one page past the limit shows whether GitHub holds more rules than the port reads
  const [rules, found] = await Promise.all([
    client.readPages(rulesPath, githubLimits.maxRulePages + 1, githubSchemas.branchRulePage),
    client.readJson(branchPath, githubSchemas.branch),
  ]);

  if (rules.length > maxRules) {
    throw new GithubError(`GitHub gave more than ${maxRules} rules for GET ${rulesPath}`, null);
  }

  if (found === null) {
    throw new GithubError(`GitHub did not find GET ${branchPath}`, 404);
  }

  return collectRequiredChecks(rules, found);
}

// Whether the state of a check that isn't green can change once an older run no longer counts. A run
// counts for good when its App ran the check in no other suite.
function canChange(
  checkRuns: readonly CheckRunRow[],
  statuses: readonly CommitStatusRow[],
  name: string,
): boolean {
  const pickState = (runs: readonly CheckRunRow[]) => collectCheckStates(runs, statuses, [])[name];
  const named = checkRuns.filter((run) => run.name === name);

  const isShared = (run: CheckRunRow): boolean =>
    named.some((other) => other.appID === run.appID && other.suiteID !== run.suiteID);

  const state = pickState(named);

  return (
    state !== 'success' &&
    pickState(named.filter((run) => !isShared(run))) !== state &&
    named.some((run) => isShared(run) && pickState([run]) !== state)
  );
}

// The runs of every workflow at the head, which name the workflow and the event of each check suite.
async function readWorkflowRuns(
  client: GithubClient,
  repo: string,
  head: string,
): Promise<WorkflowRunRow[] | Unreadable> {
  const path = `/repos/${repo}/actions/runs`;
  const runs: WorkflowRunRow[] = [];

  for (let page = 1; page <= githubLimits.maxCheckPages; page += 1) {
    const query = `head_sha=${head}&per_page=${githubLimits.pageSize}&page=${page}`;

    const answer = await readWorkflowRunPage(client, repo, `${path}?${query}`);

    if ('kind' in answer) {
      return answer;
    }

    runs.push(
      ...answer.workflow_runs.map((run) => ({
        suiteID: run.check_suite_id,
        workflowID: run.workflow_id,
        event: run.event,
        branch: run.head_branch,
        branchRepoID: run.head_repository?.id ?? null,
        runNumber: run.run_number,
      })),
    );

    if (answer.workflow_runs.length < githubLimits.pageSize || runs.length >= answer.total_count) {
      return runs;
    }
  }

  throw new GithubError(
    `GitHub gave more than ${maxCheckRows} workflow runs for GET ${path}`,
    null,
  );
}

// GitHub answers 403 or 404 when the App may not read Actions, and 403 past its rate limit too.
async function readWorkflowRunPage(client: GithubClient, repo: string, path: string) {
  const answer = await toSettledResult(client.readJson(path, githubSchemas.workflowRunPage));

  if (answer.status === 'fulfilled' && answer.value !== null) {
    return answer.value;
  }

  const error =
    answer.status === 'rejected' ? answer.reason : new GithubError('GitHub did not find it', 404);

  if (error instanceof GithubError && (error.status === 403 || error.status === 404)) {
    return {
      kind: 'unreadable',
      reason: `GitHub answered ${error.status} to the list of workflow runs of the repo ${repo}, which tells apart the workflows that share a check's name: give the GitHub App read access to Actions, or try again later if its rate limit is spent`,
    } as const;
  }

  throw error;
}

function pickMergeable(mergeable: boolean | null): Mergeable {
  if (mergeable === null) {
    return 'unknown';
  }

  return mergeable ? 'clean' : 'conflict';
}
