import { readOptionalText } from '@zgeoff/std';
import { z } from 'zod';
import { getSessionRecordPath } from './get-session-record-path.ts';
import type { SessionRecord } from './types.ts';

const modelTotalsSchema = z.object({
  inputTokens: z.number(),
  outputTokens: z.number(),
  cacheReadInputTokens: z.number(),
  cacheCreationInputTokens: z.number(),
});

const totalsSchema = z.object({
  models: z.record(z.string(), modelTotalsSchema),
  costUSD: z.number(),
});

const sessionRecordSchema = z.object({
  worktreeAttemptID: z.string(),
  repo: z.string().nullable(),
  startCommit: z.string().nullable(),
  totals: totalsSchema,
});

// The session's record, or null when this host never started the session.
export async function readSessionRecord(
  root: string,
  sessionID: string,
): Promise<SessionRecord | null> {
  const text = await readOptionalText(getSessionRecordPath(root, sessionID));

  return text === undefined ? null : sessionRecordSchema.parse(JSON.parse(text));
}
