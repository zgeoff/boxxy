import type { CheckReading, CheckState } from '@boxxy/model';

// The state of each check at the head. A builder names the checks it cites, and can post a commit
// status of any name, so only a check run counts for a cited name, and a status reads as no run.
export function collectCheckStates(
  checks: ReadonlyMap<string, CheckReading>,
  cited: readonly string[],
): Map<string, CheckState> {
  const citedNames = new Set(cited);

  return new Map(
    [...checks]
      .filter(([name, check]) => !citedNames.has(name) || check.source === 'check-run')
      .map(([name, check]) => [name, check.state]),
  );
}
