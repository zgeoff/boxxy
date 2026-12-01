import { formatUTCDate } from './format-utc-date.ts';
import type { Previous, PreviousCloseOut, PreviousPullRequest } from './types.ts';

// The `previous` placeholder of a launch prompt: the failed attempt that the claim continues from,
// as markdown with no heading. The empty string when there is none. Pure.
export function renderPrevious(previous: Previous | null): string {
  if (previous === null) {
    return '';
  }

  return [
    renderFailure(previous),
    renderPullRequest(previous.pullRequest),
    renderCommits(previous),
    renderCloseOut(previous.closeOut),
    renderNotes(previous),
    renderTranscript(previous),
  ]
    .filter((part) => part !== '')
    .join('\n\n');
}

function renderFailure(previous: Previous): string {
  const failure = previous.failure === null ? '' : `: ${previous.failure}`;
  const ran = previous.ranMs === null ? '' : `, after ${formatMinutes(previous.ranMs)}`;
  const detail = previous.exitDetail === null ? '' : ` atc said: ${previous.exitDetail}.`;

  return `Attempt ${previous.number} failed${failure}${ran}.${detail}`;
}

const msPerMinute = 60_000;

function formatMinutes(durationMs: number): string {
  const minutes = Math.max(1, Math.round(durationMs / msPerMinute));

  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

function renderPullRequest(pullRequest: PreviousPullRequest | null): string {
  if (pullRequest === null) {
    return 'Pull request: none';
  }

  const head = pullRequest.head === null ? '' : `, head ${pullRequest.head}`;

  return `Pull request: #${pullRequest.number}, ${pullRequest.state}${head}, ${pullRequest.url}`;
}

function renderCommits(previous: Previous): string {
  if (previous.commitsError !== null) {
    return `Commits: unknown, because ${previous.commitsError}`;
  }

  if (previous.commits === null) {
    return '';
  }

  if (previous.commits.length === 0) {
    return 'Commits: none';
  }

  const lines = previous.commits.map((commit) => `- ${commit.sha} ${commit.subject}`);

  return ['Commits, newest first:', ...lines].join('\n');
}

function renderCloseOut(closeOut: PreviousCloseOut | null): string {
  if (closeOut === null) {
    return '';
  }

  const reason = closeOut.reason === null ? '' : ` ${closeOut.reason}`;
  const summary = `Close-out: ${closeOut.outcome ?? 'sent'}.${reason}`;

  if (closeOut.friction.length === 0) {
    return summary;
  }

  const friction = closeOut.friction.map(
    (entry) => `- ${entry.target.kind} ${entry.target.name}: ${entry.change}`,
  );

  return [summary, ['Friction:', ...friction].join('\n')].join('\n\n');
}

function renderNotes(previous: Previous): string {
  if (previous.notes.length === 0) {
    return '';
  }

  const lines = previous.notes.map((note) => `- ${formatUTCDate(note.at)}: ${note.text}`);

  return ['Progress notes:', ...lines].join('\n');
}

function renderTranscript(previous: Previous): string {
  const state =
    previous.transcript.state === 'not-saved' ? 'not saved yet' : previous.transcript.state;

  return `Transcript: ${state}. Read it with \`${previous.transcript.command}\`.`;
}
