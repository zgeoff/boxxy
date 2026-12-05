import type { ActorRef, AttemptRow, RunnerFault } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { writeAttemptMove } from '../attempts/write-attempt-move.ts';
import { writeSessionBind } from '../attempts/write-session-bind.ts';
import { settleAttempt } from '../closeouts/settle-attempt.ts';
import type { ResumeClaimInput } from './types.ts';

const secondMs = 1000;

// Marks the try, then resumes a woken or dropped attempt's session outside the store lock. A
// refusal for capacity sleeps the row again, or settles it as `resume-lost` past the give-up time;
// any other answer but `started` leaves it `waking` for the reading. Returns a fault or null.
export async function resumeClaim(input: ResumeClaimInput): Promise<RunnerFault | null> {
  const claimed = input.claim.attempt;
  const actor: ActorRef = `boxxy:runner:${claimed.runner}`;
  const base = { actor, now: input.now, newId: input.newId };

  invariant(claimed.pool !== null, 'a woken attempt was picked into a pool');

  const pool = claimed.pool;

  const marked = await input.store.exclusive((tx) =>
    writeAttemptMove(tx, claimed.id, { kind: 'resume-tried' }, { ...base, seen: claimed }),
  );

  if (marked.kind !== 'applied') {
    return null;
  }

  const attempt = await input.store.read(async (tx) => {
    const row = await tx.readAttempt(claimed.id);

    invariant(row !== null, `the runner marked a stored attempt: ${claimed.id}`);

    return row;
  });

  const outcome = await input.worker.resume(attempt);

  if (outcome.kind === 'refused' && outcome.cause === 'capacity') {
    input.backoff.clearHostRefusals(pool);

    input.backoff.hold(
      pool,
      brandSchemas.instant.parse(input.now + input.rules.recovery.capacity.holdSeconds * secondMs),
    );

    await (isPastGiveUp(attempt, input)
      ? settleAttempt({
          ...base,
          store: input.store,
          attempt: attempt.id,
          forced: 'resume-lost',
          sessionStopped: true,
          seen: attempt,
          rules: input.rules,
          repos: input.repos,
        })
      : input.store.exclusive((tx) =>
          writeAttemptMove(tx, attempt.id, { kind: 'wake-refused' }, { ...base, seen: attempt }),
        ));
  }

  if (outcome.kind === 'refused') {
    return {
      kind: 'fault',
      fault: 'wake-refused',
      attempt: attempt.id,
      item: attempt.item,
      cause: outcome.cause,
      reason: outcome.reason,
    };
  }

  if (outcome.kind !== 'started') {
    return null;
  }

  return input.store.exclusive(async (tx) => {
    const moved = await writeAttemptMove(
      tx,
      attempt.id,
      { kind: 'resumed', atcSession: outcome.atcSession, caller: outcome.caller },
      base,
    );

    const row = await tx.readAttempt(attempt.id);

    return moved.kind === 'applied' && row !== null && outcome.agentSession !== null
      ? writeSessionBind(
          tx,
          row,
          { atcSession: outcome.atcSession, agentSession: outcome.agentSession },
          base,
        )
      : null;
  });
}

const minuteMs = 60_000;

// A session that dropped, and was not resumed within the give-up time, is lost. A wake from sleep
// has no drop time, and the reading's own give-up covers it.
function isPastGiveUp(attempt: AttemptRow, input: ResumeClaimInput): boolean {
  return (
    attempt.droppedAt !== null &&
    input.now - attempt.droppedAt >= input.rules.recovery.resume.giveUpMinutes * minuteMs
  );
}
