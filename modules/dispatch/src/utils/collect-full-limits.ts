import { isMatched } from '@boxxy/engine';
import type { FieldBag, PolicyLimit } from '../types.ts';

// Each limit that counts a run with these fields and has no free seat. The claim passes over a run
// with any.
export function collectFullLimits(
  limits: readonly PolicyLimit[],
  seatCounts: ReadonlyMap<string, number>,
  fields: FieldBag,
): PolicyLimit[] {
  return limits.filter(
    (limit) => isMatched(limit.counts, fields) && (seatCounts.get(limit.name) ?? 0) >= limit.max,
  );
}
