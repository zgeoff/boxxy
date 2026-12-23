import { z } from 'zod';

const requiredCheck = z.object({ context: z.string().min(1) });
const runCount = z.number().int().nonnegative();
const positiveID = z.number().int().positive();
const sha = z.string().min(1);
const headSha = z.object({ sha });
const baseRef = z.object({ ref: sha });
const headRef = z.object({ ref: z.string() });
const label = z.object({ name: z.string() });

// GitHub's own name is `enforcement_level`; `off` lists contexts that the branch does not require
const classicRequiredChecks = z.object({
  enforcement_level: z.string().optional(),
  contexts: z.array(sha),
  checks: z.array(requiredCheck).optional(),
});

const checkRun = z.object({
  id: positiveID,
  app: z.object({ id: positiveID }).nullish(),
  check_suite: z.object({ id: positiveID }).nullish(),
  name: z.string(),
  status: z.string(),
  conclusion: z.string().nullable(),
});

const listedRepo = z.object({ id: positiveID });

const workflowRun = z.object({
  check_suite_id: positiveID,
  workflow_id: positiveID,
  event: z.string(),
  head_branch: z.string().nullable(),
  head_repository: listedRepo.nullish(),
  run_number: positiveID,
});

const commitStatus = z.object({ context: z.string(), state: z.string() });

const listedPullRequest = z.object({
  number: positiveID,

  // GitHub gives a null head repo when the fork that held the branch is deleted
  head: headRef.extend({ repo: listedRepo.nullable() }),
  base: z.object({ repo: listedRepo }),
  labels: z.array(label),
});

const protection = z.object({ required_status_checks: classicRequiredChecks.optional() });

export const githubSchemas = {
  installation: z.object({ id: positiveID }),
  installationToken: z.object({ token: sha }),

  // `mergeable` is null while GitHub works out whether the head merges into the base
  pullRequest: z.object({
    id: positiveID,
    title: z.string(),
    state: z.enum(['open', 'closed']),
    merged_at: z.string().nullable(),
    merge_commit_sha: z.string().nullable(),
    mergeable: z.boolean().nullable(),
    head: headSha,
    base: baseRef,
  }),
  pullRequestPage: z.array(listedPullRequest),

  // each ref that starts with the asked prefix, such as `refs/heads/try/t_91c2/polish`
  matchingRefs: z.array(z.object({ ref: z.string().startsWith('refs/heads/') })),
  checkRunPage: z.object({ total_count: runCount, check_runs: z.array(checkRun) }),
  workflowRunPage: z.object({ total_count: runCount, workflow_runs: z.array(workflowRun) }),
  combinedStatus: z.object({ total_count: runCount, statuses: z.array(commitStatus) }),
  merged: z.object({ sha, merged: z.literal(true) }),
  refusal: z.object({ message: z.string() }),
  branchRulePage: z.array(z.object({ type: z.string(), parameters: z.unknown().optional() })),
  requiredStatusChecksRule: z.object({ required_status_checks: z.array(requiredCheck) }),
  branch: z.object({ protection: protection.optional() }),
} as const;
