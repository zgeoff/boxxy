import type {
  AtcSessionId,
  AttemptRow,
  AttemptTranscriptRow,
  ClaimStore,
  Instant,
  SavedArchive,
  TranscriptArchive,
  WorkerKind,
} from '@boxxy/model';
import { match } from 'ts-pattern';
import { timeouts } from '../timeouts.ts';
import { buildTranscriptChange } from './build-transcript-change.ts';

interface TranscriptWriteInput {
  readonly store: ClaimStore;
  readonly worker: WorkerKind;
  readonly archive: TranscriptArchive;
  readonly session: AtcSessionId;
  readonly now: Instant;
  readonly createCopySignal: (budgetMs: number) => AbortSignal;
}

// the error of a transcript read, write or row store that threw
export interface TranscriptFailure {
  readonly error: unknown;
}

// Saves the transcript, then stores a row, saved or missing with the reason, for each attempt of the
// session that has none; with none to store, it copies nothing. A copy or a row store that throws,
// or a copy past its budget, is answered, so cleanup forgets the session all the same.
export async function writeSessionTranscript(
  input: TranscriptWriteInput,
): Promise<TranscriptFailure | null> {
  try {
    return await writeTranscriptAndRows(input);
  } catch (error) {
    return { error };
  }
}

async function writeTranscriptAndRows(
  input: TranscriptWriteInput,
): Promise<TranscriptFailure | null> {
  const listed = await input.store.read(async (tx) => {
    const attempts = await tx.listSessionAttempts(input.session);

    const unsaved: AttemptRow[] = [];

    for (const attempt of attempts) {
      if ((await tx.readAttemptTranscript(attempt.id)) === null) {
        unsaved.push(attempt);
      }
    }

    return { attempts, unsaved };
  });

  if (listed.unsaved.length === 0) {
    return null;
  }

  const written = await tryWriteArchive(input, listed.attempts);

  await input.store.exclusive(async (tx) => {
    const rows: AttemptTranscriptRow[] = [];

    for (const attempt of listed.unsaved) {
      if ((await tx.readAttemptTranscript(attempt.id)) === null) {
        rows.push(buildTranscriptRow(attempt, written, input.now));
      }
    }

    if (rows.length > 0) {
      await tx.applyChange(buildTranscriptChange(rows, input.now));
    }
  });

  return written.kind === 'failed' ? { error: written.error } : null;
}

type ArchiveWrite =
  | { readonly kind: 'saved'; readonly saved: SavedArchive }
  | { readonly kind: 'missing'; readonly reason: string }
  | { readonly kind: 'failed'; readonly error: unknown };

async function tryWriteArchive(
  input: TranscriptWriteInput,
  attempts: readonly AttemptRow[],
): Promise<ArchiveWrite> {
  const budgetSeconds = timeouts.transcriptCopySeconds;
  const signal = input.createCopySignal(budgetSeconds * 1000);

  try {
    return await Promise.race([
      writeArchive(input, attempts),
      waitForAbort(signal, `the transcript copy ran past its ${budgetSeconds}-second budget`),
    ]);
  } catch (error) {
    return { kind: 'failed', error };
  }
}

async function writeArchive(
  input: TranscriptWriteInput,
  attempts: readonly AttemptRow[],
): Promise<ArchiveWrite> {
  const transcript = await input.worker.readTranscript(input.session);

  if (transcript.kind === 'absent') {
    return { kind: 'missing', reason: 'atc lists no such session' };
  }

  if (transcript.kind === 'unsupported') {
    return { kind: 'missing', reason: transcript.reason };
  }

  const record = await input.worker.readSessionRecord(input.session);

  const saved = await input.archive.write({
    header: {
      atcSession: input.session,
      record: record.kind === 'read' ? record.record : null,
      exitDetail: attempts.at(-1)?.exitDetail ?? null,
    },
    rows: transcript.rows,
  });

  return { kind: 'saved', saved };
}

// The copy is left to finish or fail on its own: the race only stops cleanup waiting on it.
function waitForAbort(signal: AbortSignal, message: string): Promise<never> {
  return new Promise((_resolve, reject) => {
    const abort = (): void => {
      reject(new Error(message));
    };

    if (signal.aborted) {
      abort();
    } else {
      signal.addEventListener('abort', abort, { once: true });
    }
  });
}

function buildTranscriptRow(
  attempt: AttemptRow,
  written: ArchiveWrite,
  now: Instant,
): AttemptTranscriptRow {
  const missing = {
    attempt: attempt.id,
    state: 'missing' as const,
    path: null,
    bytes: null,
    rows: null,
    savedAt: null,
  };

  return match(written)
    .with({ kind: 'saved' }, (write) => ({
      attempt: attempt.id,
      state: 'saved' as const,
      path: write.saved.path,
      bytes: write.saved.bytes,
      rows: write.saved.rows,
      savedAt: now,
      error: null,
    }))
    .with({ kind: 'missing' }, (write) => ({ ...missing, error: write.reason }))
    .with({ kind: 'failed' }, (write) => ({ ...missing, error: formatError(write.error) }))
    .exhaustive();
}

const errorMaxChars = 500;

function formatError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);

  return text.slice(0, errorMaxChars);
}
