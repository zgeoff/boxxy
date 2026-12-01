import type { Forge, ItemDetailRows, PhaseName, PullRequestRow, StoreTx } from '@boxxy/model';
import { buildPrevious } from './build-previous.ts';
import { pickPreviousAttempt } from './pick-previous-attempt.ts';
import { pickPreviousPullRequest } from './pick-previous-pull-request.ts';
import type { Previous, PreviousReading } from './types.ts';

export interface ReadPreviousInput {
  readonly tx: StoreTx;
  readonly forge: Forge | null;
  readonly detail: ItemDetailRows;
  readonly phase: PhaseName;
}

// The `previous` of a claim of the phase: the item's failed latest attempt of the phase, with its
// notes and transcript from the store and its commits from the forge. Null when the phase has no
// such attempt. A forge read that fails leaves no commits and its reason, and the claim goes on.
export async function readPrevious(input: ReadPreviousInput): Promise<Previous | null> {
  const attempt = pickPreviousAttempt(input.detail.attempts, input.phase);

  if (attempt === null) {
    return null;
  }

  const transcript = await input.tx.readAttemptTranscript(attempt.id);
  const notes = await input.tx.listAttemptNotes(attempt.id);

  const pullRequest = pickPreviousPullRequest(
    attempt,
    input.detail.attempts,
    input.detail.pullRequests,
  );

  const reading = await readCommits(input.forge, pullRequest);

  return buildPrevious({ attempt, transcript, notes, pullRequest, reading });
}

async function readCommits(
  forge: Forge | null,
  pullRequest: PullRequestRow | null,
): Promise<PreviousReading> {
  if (pullRequest === null) {
    return { kind: 'none' };
  }

  if (forge === null) {
    return { kind: 'failed', reason: 'this server reads no forge' };
  }

  try {
    return await readPullRequestCommits(forge, pullRequest);
  } catch (error) {
    return { kind: 'failed', reason: error instanceof Error ? error.message : String(error) };
  }
}

async function readPullRequestCommits(
  forge: Forge,
  pullRequest: PullRequestRow,
): Promise<PreviousReading> {
  const ref = { repo: pullRequest.repo, number: pullRequest.number };

  const reading = await forge.readPullRequest(ref);

  if (reading === 'not-found') {
    return { kind: 'failed', reason: `GitHub holds no pull request ${ref.repo}#${ref.number}` };
  }

  return {
    kind: 'pull-request',
    state: reading.state,
    head: reading.head,
    commits: reading.commits,
  };
}
