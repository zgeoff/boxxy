import { z } from 'zod';
import type { SessionRecord } from './types.ts';

const text = z.string().max(4096);
const textOrNull = text.nullable();

// atc records at most 64 of each scope entry; the cap leaves room for a later atc to raise that.
const maxEntries = 1000;

const workspaceSchema = z.object({
  path: text,
  branch: textOrNull,
  repoURL: textOrNull,
  sha: textOrNull,
});

const worktreeSchema = z.object({ path: text, branch: textOrNull });
const branchSchema = z.object({ name: text, repo: text });

const pullRequestSchema = z.object({
  repo: text,
  number: z.number().int(),
  url: text,
  branch: text,
});

const scopeSchema = z.object({
  workspace: workspaceSchema,
  worktrees: z.array(worktreeSchema).max(maxEntries),
  branches: z.array(branchSchema).max(maxEntries),
  pullRequests: z.array(pullRequestSchema).max(maxEntries),
});

// The fields of atc's session record that boxxy keeps; the parse drops the rest.
export const sessionRecordSchema: z.ZodType<SessionRecord> = z.object({
  session: text,
  target: text,
  revision: z.number().int().positive(),
  updatedAt: text,
  scope: scopeSchema,
});
