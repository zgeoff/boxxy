import type { AttemptRow } from '@boxxy/model';
import { toAttemptSummary } from '@boxxy/model';
import { formatInstant } from './format-instant.ts';

// An attempt as its summary, with every time as an ISO string.
export function buildAttemptRecord(attempt: AttemptRow) {
  const summary = toAttemptSummary(attempt);

  return {
    ...summary,
    claimedAt: formatInstant(summary.claimedAt),
    startedAt: summary.startedAt === null ? null : formatInstant(summary.startedAt),
    endedAt: summary.endedAt === null ? null : formatInstant(summary.endedAt),
  };
}
