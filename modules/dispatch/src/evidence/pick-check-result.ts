import type { CheckReading, CheckedEvidenceRefusal, CommitSha } from '@boxxy/model';
import { match } from 'ts-pattern';

export type CheckResult =
  | { readonly kind: 'passed' }
  | { readonly kind: 'pending' }
  | { readonly kind: 'refused'; readonly refusal: CheckedEvidenceRefusal };

// A check with no run yet is pending, as one still going is: merge requires the check, so the
// builder never waits for it. Only a check run counts: any token that can post a commit status can
// post one of any name, so a status alone reads as no run.
export function pickCheckResult(
  check: string,
  head: CommitSha,
  reading: CheckReading | undefined,
): CheckResult {
  if (reading?.source !== 'check-run') {
    return { kind: 'pending' };
  }

  return match(reading.state)
    .with('success', () => ({ kind: 'passed' }) as const)
    .with('pending', () => ({ kind: 'pending' }) as const)
    .with('failure', 'other', () => ({
      kind: 'refused' as const,
      refusal: { reason: 'check-failed' as const, check, head },
    }))
    .exhaustive();
}
