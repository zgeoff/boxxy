import type { AttemptRow, EvidenceRow } from '@boxxy/model';
import { buildCloseOutSchema } from '@boxxy/model';

// The names of the checks that the item's latest `built` close-out cites as evidence, each once.
// The merge requires them, so a builder cites a check without waiting for it to finish.
export function collectCitedChecks(
  attempts: readonly AttemptRow[],
  evidence: readonly EvidenceRow[],
): string[] {
  const built = attempts.findLast(
    (attempt) =>
      attempt.phase === 'build' && attempt.state === 'succeeded' && attempt.outcome === 'built',
  );

  const closeOut = buildCloseOutSchema.safeParse(built?.closeOut);

  if (!closeOut.success) {
    return [];
  }

  const cited = new Set(closeOut.data.criteria.map((entry) => entry.evidence));

  const names = evidence
    .filter((row) => row.kind === 'check' && cited.has(row.factId))
    .map((row) => row.ref);

  return [...new Set(names)];
}
