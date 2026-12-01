import type { AtcSessionId, AttemptRow, ItemId, KeptSession } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import { writeAttemptMove } from '../attempts/write-attempt-move.ts';
import { timeouts } from '../timeouts.ts';
import { buildKeptClear } from './build-kept-clear.ts';
import { buildTranscriptChange } from './build-transcript-change.ts';
import { isKeptDue } from './is-kept-due.ts';
import type { ForgetReport, ForgetSessionsInput, UnreadStray, UnsavedTranscript } from './types.ts';
import type { TranscriptFailure } from './write-session-transcript.ts';
import { writeSessionTranscript } from './write-session-transcript.ts';

const hourMs = 3_600_000;

interface SessionForget {
  readonly kind: 'done' | 'failed';
  readonly failure: TranscriptFailure | null;
}

// The cleanup of one runner tick: the sessions of settled attempts that are not kept, and the
// kept sessions that are due. Each session's transcript is saved, or recorded missing, before its
// forget. A forget the worker does not confirm is tried again on the next tick.
export async function forgetSessions(input: ForgetSessionsInput): Promise<ForgetReport> {
  const strayCutoff = brandSchemas.instant.parse(
    Math.max(0, input.now - timeouts.strayHours * hourMs),
  );

  const rows = await input.store.read(async (tx) => ({
    kept: await tx.listKeptSessions(),
    due: await tx.listSessionsToForget(strayCutoff),
  }));

  const forgotten: AtcSessionId[] = [];
  const failed: AtcSessionId[] = [];
  const unread: UnreadStray[] = [];
  const unsaved: UnsavedTranscript[] = [];

  const collect = (result: SessionForget, session: AtcSessionId): void => {
    (result.kind === 'done' ? forgotten : failed).push(session);

    if (result.failure !== null) {
      unsaved.push({ session, error: result.failure.error });
    }
  };

  for (const entry of rows.kept) {
    const isDue = await input.store.read(async (tx) =>
      isKeptDue({
        kept: entry.kept,
        item: await tx.readItem(entry.item, input.now, input.rules),
        latest: await tx.findAttemptBySession(entry.kept.atcSession),
        now: input.now,
      }),
    );

    if (isDue) {
      const result = await forgetKept(input, entry.item, entry.kept);

      collect(result, entry.kept.atcSession);
    }
  }

  for (const attempt of rows.due) {
    const result = await forgetAttempt(input, attempt);

    if (result.kind === 'unread') {
      unread.push({ attempt: attempt.id, error: result.error });
    } else if (result.session !== null) {
      collect(result, result.session);
    } else if (result.failure !== null) {
      unsaved.push({ session: null, attempt: attempt.id, error: result.failure.error });
    }
  }

  return { forgotten, failed, unread, unsaved };
}

async function forgetKept(
  input: ForgetSessionsInput,
  item: ItemId,
  kept: KeptSession,
): Promise<SessionForget> {
  const failure = await writeSessionTranscript({ ...input, session: kept.atcSession });
  const outcome = await input.worker.forget(kept.atcSession);

  if (outcome.kind !== 'forgotten' && outcome.kind !== 'absent') {
    return { kind: 'failed', failure };
  }

  await input.store.exclusive(async (tx) => {
    const moved = await writeAttemptMove(
      tx,
      kept.attempt,
      { kind: 'session-forgotten' },
      { ...buildBase(input), also: [buildKeptClear(item, kept)] },
    );

    if (moved.kind !== 'applied') {
      await tx.applyChange({
        at: input.now,
        writes: [buildKeptClear(item, kept)],
        facts: [],
      });
    }
  });

  return { kind: 'done', failure };
}

function buildBase(input: ForgetSessionsInput) {
  return { actor: input.actor, now: input.now, newId: input.newId };
}

interface SessionUnread {
  readonly kind: 'unread';
  readonly error: unknown;
}

type AttemptForget = (SessionForget & { readonly session: AtcSessionId | null }) | SessionUnread;

// atc refuses the forget of a live session, so a stray whose stop the runner never confirmed is
// stopped first. The stop is recorded before the transcript's save, so the save finds the attempt
// by its session.
async function forgetAttempt(
  input: ForgetSessionsInput,
  attempt: AttemptRow,
): Promise<AttemptForget> {
  const isStray = attempt.strayedAt !== null && attempt.sessionStoppedAt === null;

  const read = await readAttemptSession(input, attempt);

  if (read.kind === 'unread') {
    return read;
  }

  const session = read.session;

  if (session === null) {
    const failure = await writeSessionlessForget(input, attempt, isStray);

    return { kind: 'done', failure, session };
  }

  if (isStray) {
    const stop = await input.worker.stop({ ...attempt, atcSession: session });

    if (stop.kind !== 'stopped' && stop.kind !== 'absent') {
      return { kind: 'failed', failure: null, session };
    }

    await input.store.exclusive((tx) =>
      writeAttemptMove(
        tx,
        attempt.id,
        { kind: 'stray-stopped', atcSession: session },
        buildBase(input),
      ),
    );
  }

  const failure = await writeSessionTranscript({ ...input, session });
  const outcome = await input.worker.forget(session);

  if (outcome.kind !== 'forgotten' && outcome.kind !== 'absent') {
    return { kind: 'failed', failure, session };
  }

  await input.store.exclusive((tx) =>
    writeAttemptMove(tx, attempt.id, { kind: 'session-forgotten' }, buildBase(input)),
  );

  return { kind: 'done', failure, session };
}

interface SessionRead {
  readonly kind: 'read';

  // null: no session appeared in the stray window, so none is left to stop
  readonly session: AtcSessionId | null;
}

// Only a stray whose spawn got no answer lacks a session; the worker finds it by the spawn name.
// That lookup throws when atc gives no answer, and one lost answer must not end the tick's cleanup.
async function readAttemptSession(
  input: ForgetSessionsInput,
  attempt: AttemptRow,
): Promise<SessionRead | SessionUnread> {
  if (attempt.atcSession !== null) {
    return { kind: 'read', session: attempt.atcSession };
  }

  try {
    const reading = await input.worker.reconcile(attempt);

    return { kind: 'read', session: reading.kind === 'absent' ? null : reading.atcSession };
  } catch (error) {
    return { kind: 'unread', error };
  }
}

// A stray whose session never appeared: nothing to stop, save or forget, and no transcript at all.
// The missing row has its own write, so a failed store of it never undoes the forget or stops the
// pass.
async function writeSessionlessForget(
  input: ForgetSessionsInput,
  attempt: AttemptRow,
  isStray: boolean,
): Promise<TranscriptFailure | null> {
  await input.store.exclusive(async (tx) => {
    if (isStray) {
      await writeAttemptMove(
        tx,
        attempt.id,
        { kind: 'stray-stopped', atcSession: null },
        buildBase(input),
      );
    }

    await writeAttemptMove(tx, attempt.id, { kind: 'session-forgotten' }, buildBase(input));
  });

  try {
    await input.store.exclusive((tx) =>
      tx.applyChange(
        buildTranscriptChange(
          [
            {
              attempt: attempt.id,
              state: 'missing',
              path: null,
              bytes: null,
              rows: null,
              savedAt: null,
              error: 'no session appeared for the spawn',
            },
          ],
          input.now,
        ),
      ),
    );

    return null;
  } catch (error) {
    return { error };
  }
}
