import { findPullRequestLink } from '@boxxy/closeout';
import type { AttemptRow, CheckedEvidenceRefusal, CommitSha } from '@boxxy/model';
import { pickCheckResult } from './pick-check-result.ts';
import { pickVerdictRefusal } from './pick-verdict-refusal.ts';
import type { RecordEvidenceInput } from './types.ts';

export interface CheckedDraft {
  readonly kind: 'check' | 'verdict';
  readonly ref: string;
}

// `pending`: a check still going, or one with no run yet, at `head`
export type CheckedReading =
  | { readonly kind: 'passed' | 'pending'; readonly head: CommitSha }
  | { readonly kind: 'retry' }
  | { readonly kind: 'refused'; readonly refusal: CheckedEvidenceRefusal };

// Reads the item's latest pull request from the forge, and the check or the verify result at its
// head. A forge call that throws is a `retry`, and nothing has been written yet. A `verdict` reads
// the checks twice, because the verifier's `readAt` reads them again and takes no checks reading.
export async function readCheckedEvidence(
  input: RecordEvidenceInput,
  attempt: AttemptRow,
  draft: CheckedDraft,
): Promise<CheckedReading> {
  const forge = input.forge;
  const verifier = input.verifier;

  if (forge === null || verifier === null) {
    return { kind: 'refused', refusal: { reason: 'no-forge' } };
  }

  const detail = await input.store.read((tx) =>
    tx.readItemDetail(attempt.item, input.now, input.rules),
  );

  const link = findPullRequestLink(detail?.pullRequests ?? []);

  if (link === null) {
    return { kind: 'refused', refusal: { reason: 'no-pull-request' } };
  }

  const ref = { repo: link.repo, number: link.number };

  try {
    const reading = await forge.readPullRequest(ref);

    if (reading === 'not-found' || reading.state !== 'open') {
      return { kind: 'refused', refusal: { reason: 'pull-request-closed' } };
    }

    const head = reading.head;

    const checks = await forge.readChecks(link.repo, head);

    if (draft.kind === 'check') {
      const result = pickCheckResult(draft.ref, head, checks.get(draft.ref));

      return result.kind === 'refused' ? result : { kind: result.kind, head };
    }

    const verify = await verifier.readAt(ref, head);

    const refusal = pickVerdictRefusal(draft.ref, head, checks.get(input.gateCheck), verify);

    return refusal === null ? { kind: 'passed', head } : { kind: 'refused', refusal };
  } catch {
    return { kind: 'retry' };
  }
}
