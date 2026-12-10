import { definePlugin } from '@boxxy/kit';
import { mergeJob } from './merge-job.ts';
import { merge } from './merge.ts';

export const githubPlugin = definePlugin({ name: 'github', steps: [merge], functions: [mergeJob] });
