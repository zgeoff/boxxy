import type { AttemptRow, PhaseName } from '@boxxy/model';

// The attempt that a claim of the phase continues from: the latest settled attempt of the phase,
// when it failed. Null when the phase has no settled attempt, or its latest one succeeded. Pure.
export function pickPreviousAttempt(
  history: readonly AttemptRow[],
  phase: PhaseName,
): AttemptRow | null {
  const latest = history.findLast(
    (attempt) =>
      attempt.phase === phase && (attempt.state === 'succeeded' || attempt.state === 'failed'),
  );

  return latest?.state === 'failed' ? latest : null;
}
