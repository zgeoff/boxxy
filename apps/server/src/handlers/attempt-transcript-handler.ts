import type { TranscriptRow } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import type { AttemptWindow } from '../transcripts/make-attempt-row-filter.ts';
import { makeAttemptRowFilter } from '../transcripts/make-attempt-row-filter.ts';
import { api } from './api.ts';

const defaultLimit = 100;

// The owner's read of an attempt's saved transcript, one page of rows at a time. The attempts of a
// kept session share one file, so the read keeps only the attempt's rows. The cursor is the index
// of the page's first row among them.
export const attemptTranscriptHandler = api.attempt.transcript.handler(async (options) => {
  const input = options.input;
  const deps = options.context.deps;
  const notFound = options.errors.NOT_FOUND;
  const attemptID = brandSchemas.attemptId.safeParse(input.attempt);

  const read = attemptID.success
    ? await deps.store.read(async (tx) => ({
        attempt: await tx.readAttempt(attemptID.data),
        transcript: await tx.readAttemptTranscript(attemptID.data),
      }))
    : null;

  if (read === null || read.attempt === null) {
    throw notFound({ data: { attempt: input.attempt } });
  }

  const transcript = read.transcript;

  if (transcript === null) {
    return { state: 'not-saved' as const };
  }

  if (transcript.state === 'missing' || transcript.path === null) {
    return { state: 'missing' as const, error: transcript.error };
  }

  const file = await deps.archive.read(transcript.path);

  if (file === null) {
    return { state: 'missing' as const, error: `the archive holds no file ${transcript.path}` };
  }

  const start = Number(input.cursor ?? '0');
  const limit = input.limit ?? defaultLimit;

  const page = await readPage(
    file.rows,
    {
      startMs: read.attempt.startedAt ?? read.attempt.claimedAt,
      endMs: read.attempt.endedAt,
    },
    start,
    limit,
  );

  return {
    state: 'saved' as const,
    header: file.header,
    rows: page.rows,
    next: page.more ? String(start + limit) : null,
  };
});

// reads the attempt's rows only as far as the row after the page, which tells whether more follow
async function readPage(
  rows: AsyncIterable<TranscriptRow>,
  window: AttemptWindow,
  start: number,
  limit: number,
): Promise<{ readonly rows: TranscriptRow[]; readonly more: boolean }> {
  const keep = makeAttemptRowFilter(window);
  const page: TranscriptRow[] = [];
  let index = 0;

  for await (const row of rows) {
    if (keep(row)) {
      if (index >= start + limit) {
        return { rows: page, more: true };
      }

      if (index >= start) {
        page.push(row);
      }

      index += 1;
    }
  }

  return { rows: page, more: false };
}
