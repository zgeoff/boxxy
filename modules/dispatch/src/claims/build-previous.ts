import type {
  AttemptNoteRow,
  AttemptRow,
  AttemptTranscriptRow,
  ForgeCommit,
  PullRequestRow,
} from '@boxxy/model';
import { getCloseOutSummary } from '@boxxy/model';
import type {
  Previous,
  PreviousCloseOut,
  PreviousCommit,
  PreviousPullRequest,
  PreviousReading,
} from './types.ts';

export interface PreviousParts {
  readonly attempt: AttemptRow;

  // null until cleanup saves the attempt's transcript
  readonly transcript: AttemptTranscriptRow | null;
  readonly notes: readonly AttemptNoteRow[];

  // the pull request the attempt linked, else the latest build pull request of the item
  readonly pullRequest: PullRequestRow | null;
  readonly reading: PreviousReading;
}

// The `previous` of a claim, from the failed attempt and what the store and the forge hold of
// it. Pure.
export function buildPrevious(parts: PreviousParts): Previous {
  const attempt = parts.attempt;
  const closeOut = buildCloseOut(attempt);
  const reading = parts.reading;

  return {
    attempt: attempt.id,
    number: attempt.number,
    failure: attempt.failure,
    exitDetail: attempt.exitDetail,
    ranMs:
      attempt.endedAt === null ? null : attempt.endedAt - (attempt.startedAt ?? attempt.claimedAt),
    pullRequest: buildPullRequest(parts.pullRequest, reading),
    commits: reading.kind === 'pull-request' ? collectNewestCommits(reading.commits) : null,
    commitsError: reading.kind === 'failed' ? reading.reason : null,
    closeOut,
    notes: closeOut === null ? parts.notes.map((note) => ({ at: note.at, text: note.text })) : [],
    transcript: {
      state: parts.transcript?.state ?? 'not-saved',
      command: `boxxy attempt transcript ${attempt.id}`,
    },
  };
}

function buildCloseOut(attempt: AttemptRow): PreviousCloseOut | null {
  if (attempt.closeOut === null) {
    return null;
  }

  const summary = getCloseOutSummary(attempt.closeOut);

  return {
    outcome: attempt.outcome ?? summary.kind,
    reason: summary.reason,
    friction: summary.friction,
  };
}

function buildPullRequest(
  row: PullRequestRow | null,
  reading: PreviousReading,
): PreviousPullRequest | null {
  if (row === null) {
    return null;
  }

  const isRead = reading.kind === 'pull-request';

  return {
    url: row.url,
    number: row.number,
    state: isRead ? reading.state : row.state,
    head: isRead ? reading.head : null,
  };
}

const maxCommits = 30;

function collectNewestCommits(commits: readonly ForgeCommit[]): PreviousCommit[] {
  return commits
    .slice(-maxCommits)
    .toReversed()
    .map((commit) => ({ sha: commit.sha, subject: commit.message.split('\n')[0] ?? '' }));
}
