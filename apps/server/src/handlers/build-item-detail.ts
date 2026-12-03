import type { ItemGetInclude } from '@boxxy/contract';
import type { AttemptRow, AttemptTranscriptRow, ItemDetailRows, NoteRow } from '@boxxy/model';
import { toAttemptSummary } from '@boxxy/model';
import { buildAttemptRecord } from './build-attempt-record.ts';
import { buildItemRecord } from './build-item-record.ts';
import { buildItemRow } from './build-item-row.ts';
import { buildTranscriptSummary } from './build-transcript-summary.ts';
import { formatInstant } from './format-instant.ts';
import { formatRefusal } from './format-refusal.ts';

const shortAttemptCount = 3;

const noteStates: ReadonlySet<string> = new Set(['held', 'waiting', 'blocked']);

// The short view of one item, with the parts the caller named in `include`. `more` counts the
// parts that are left out.
export function buildItemDetail(detail: ItemDetailRows, include: readonly ItemGetInclude[]) {
  const item = detail.item;
  const wants = (name: ItemGetInclude) => include.includes(name);
  const withSession = wants('session');
  const attemptCount = wants('attempts') ? detail.attempts.length : shortAttemptCount;

  const attempts = detail.attempts
    .slice(-attemptCount)
    .toReversed()
    .map((attempt) => buildAttemptView(attempt, detail.transcripts, withSession));

  const omitted = {
    acceptance: item.acceptance.length,
    notes: detail.notes.length,
    evidence: detail.evidence.length,
    revisions: detail.revisions.length,
    relations: detail.relations.length,
    attempts: detail.attempts.length,
  };

  return {
    item: {
      ...buildItemRow(
        item,
        include.filter((name) => name === 'outcome' || name === 'acceptance'),
      ),
      ...(wants('body') ? { body: item.body } : {}),
      labels: [...item.labels],
      closedAt: item.closedAt === null ? null : formatInstant(item.closedAt),
      latestNote: noteStates.has(item.derived.state) ? buildLatestNote(detail.notes) : null,
    },
    attempts,
    pullRequests: detail.pullRequests.map((pullRequest) =>
      wants('evidence')
        ? {
            url: pullRequest.url,
            state: pullRequest.state,
            repo: pullRequest.repo,
            number: pullRequest.number,
            attempt: pullRequest.attempt,
            githubId: pullRequest.githubId,
            mergedAt: pullRequest.mergedAt === null ? null : formatInstant(pullRequest.mergedAt),
            mergeCommit: pullRequest.mergeCommit,
            checkedAt: formatInstant(pullRequest.checkedAt),
          }
        : { url: pullRequest.url, state: pullRequest.state },
    ),
    ...(wants('notes')
      ? {
          notes: detail.notes.map((note) => ({ ...note, at: formatInstant(note.at) })),
        }
      : {}),
    ...(wants('relations')
      ? {
          relations: detail.relations.map((relation) => ({
            ...relation,
            addedAt: formatInstant(relation.addedAt),
            removedAt: relation.removedAt === null ? null : formatInstant(relation.removedAt),
          })),
        }
      : {}),
    ...(wants('evidence')
      ? {
          evidence: detail.evidence.map((row) => ({ ...row, at: formatInstant(row.at) })),
        }
      : {}),
    ...(wants('revisions')
      ? {
          revisions: detail.revisions.map((revision) => ({
            seq: revision.seq,
            at: formatInstant(revision.at),
            actor: revision.actor,
            changed: [...revision.changed],
          })),
        }
      : {}),
    ...(wants('record')
      ? {
          record: {
            ...buildItemRecord(item),
            attempts: detail.attempts.map((attempt) => ({
              ...buildAttemptRecord(attempt),
              transcript: buildTranscriptView(attempt, detail.transcripts),
            })),
          },
        }
      : {}),
    more: {
      ...(wants('acceptance') ? {} : { acceptance: omitted.acceptance }),
      ...(wants('notes') ? {} : { notes: omitted.notes }),
      ...(wants('evidence') ? {} : { evidence: omitted.evidence }),
      ...(wants('revisions') ? {} : { revisions: omitted.revisions }),
      ...(wants('relations') ? {} : { relations: omitted.relations }),
      ...(wants('attempts') ? {} : { attempts: omitted.attempts }),
    },
  };
}

function buildAttemptView(
  attempt: AttemptRow,
  transcripts: readonly AttemptTranscriptRow[],
  withSession: boolean,
) {
  return {
    id: attempt.id,
    phase: attempt.phase,
    number: attempt.number,
    state: attempt.state,
    failure: attempt.failure,
    refusal: attempt.refusal === null ? null : formatRefusal(attempt.refusal),
    exitDetail: attempt.exitDetail,
    outcome: toAttemptSummary(attempt).outcome,
    claimedAt: formatInstant(attempt.claimedAt),
    startedAt: attempt.startedAt === null ? null : formatInstant(attempt.startedAt),
    endedAt: attempt.endedAt === null ? null : formatInstant(attempt.endedAt),
    transcript: buildTranscriptView(attempt, transcripts),
    ...(withSession
      ? {
          atcSession: attempt.atcSession,
          runner: attempt.runner,
          pool: attempt.pool,
          mode: attempt.mode,
        }
      : {}),
  };
}

// the attempt's transcript row without its file name, with its save time as an ISO string
function buildTranscriptView(attempt: AttemptRow, transcripts: readonly AttemptTranscriptRow[]) {
  const summary = buildTranscriptSummary(
    transcripts.find((row) => row.attempt === attempt.id) ?? null,
  );

  return summary === null
    ? null
    : { ...summary, savedAt: summary.savedAt === null ? null : formatInstant(summary.savedAt) };
}

// The most characters of a note that the short view keeps.
const latestNoteMaxChars = 200;

function buildLatestNote(notes: readonly NoteRow[]) {
  const latest = notes.reduce<NoteRow | null>(
    (newest, note) => (newest === null || note.seq > newest.seq ? note : newest),
    null,
  );

  if (latest === null) {
    return null;
  }

  const characters = Array.from(new Intl.Segmenter().segment(latest.text), (part) => part.segment);

  const text =
    characters.length > latestNoteMaxChars
      ? `${characters.slice(0, latestNoteMaxChars).join('')}…`
      : latest.text;

  return { at: formatInstant(latest.at), text };
}
