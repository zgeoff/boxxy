import { defineFunction } from '@boxxy/kit';
import { z } from 'zod';
import { merge } from './merge.ts';

export const mergeJob = defineFunction({
  name: 'merge-job',
  step: merge,
  settings: z.object({ method: z.enum(['merge', 'squash', 'rebase']) }),
});
