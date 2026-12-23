import { defineStep } from '@boxxy/kit';
import { z } from 'zod';

const pullRequest = z.object({ repo: z.string(), number: z.number().int() });
const names = z.array(z.string());

const input = z.object({
  pullRequest,

  // every head the flow requires; each must be the current one
  heads: names.min(1),

  // required beside the base branch's own required checks
  checks: names,
});

const repairCause = z.enum(['conflict', 'checks-red']);

export const merge = defineStep({
  name: 'merge',
  input,
  outcomes: {
    merged: z.object({ commit: z.string() }),
    repair: z.object({ cause: repairCause, failed: names }),

    // the current head is not every head in `heads`
    stale: z.object({ head: z.string() }),
    closed: z.object({}),

    // a required check stayed pending
    stalled: z.object({ pending: names }),

    // GitHub refused a clean, green head
    refused: z.object({ reason: z.string() }),

    // a repo the job may not write to, a pull request or workflow runs it can't read, or a try
    blocked: z.object({ reason: z.string() }),
  },
});
