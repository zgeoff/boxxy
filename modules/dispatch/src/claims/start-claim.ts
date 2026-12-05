import type {
  ActorRef,
  HostRefusalStreak,
  Instant,
  RecoveryRules,
  RunnerFault,
  StartOutcome,
} from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { writeAttemptMove } from '../attempts/write-attempt-move.ts';
import { settleAttempt } from '../closeouts/settle-attempt.ts';
import { resumeKeptSession } from '../sessions/resume-kept-session.ts';
import type { StartClaimInput } from './types.ts';
import { writeStartedSession } from './write-started-session.ts';

const secondMs = 1000;

// Starts the claim's session outside the store lock, and records the worker's answer. A refusal
// that keeps no attempt holds the pool back. Returns the refusal, the fault of an agent session
// that another attempt holds, or null.
export async function startClaim(input: StartClaimInput): Promise<RunnerFault | null> {
  const attempt = input.claim.attempt;
  const actor: ActorRef = `boxxy:runner:${attempt.runner}`;
  const base = { actor, now: input.now, newId: input.newId };
  const pick = input.claim.kept;

  invariant(attempt.pool !== null, 'a started attempt was picked into a pool');

  const pool = attempt.pool;
  const kept = pick.kind === 'kept' ? pick.session : null;

  // a claim that wants a kept session and finds none starts fresh, as a fallback
  const woken =
    kept === null
      ? {
          outcome: await input.worker.start(input.claim.spawn),
          resumeFallback: pick.kind === 'gone',
        }
      : await resumeKeptSession(input.worker, kept, input.claim.spawn);

  return match<StartOutcome, Promise<RunnerFault | null>>(woken.outcome)
    .with({ kind: 'started' }, (started) => {
      input.backoff.clearHostRefusals(pool);

      return input.store.exclusive((tx) =>
        writeStartedSession(
          tx,
          attempt,
          {
            via: 'start',
            atcSession: started.atcSession,
            agentSession: started.agentSession,
            caller: started.caller,
            kept,
            resumeFallback: woken.resumeFallback,
          },
          base,
        ),
      );
    })
    .with({ kind: 'unknown' }, async (unknown) => {
      await input.store.exclusive((tx) =>
        writeAttemptMove(
          tx,
          attempt.id,
          { kind: 'spawn-unanswered', reason: unknown.reason },
          base,
        ),
      );

      return null;
    })
    .with({ kind: 'refused' }, async (refused) => {
      const streak =
        refused.cause === 'host-unavailable'
          ? input.backoff.noteHostRefusal(pool, input.now)
          : null;

      // any other refusal shows that the host answered, so the unreachable streak ends
      if (refused.cause !== 'host-unavailable') {
        input.backoff.clearHostRefusals(pool);
      }

      const holdSeconds = pickHoldSeconds(refused.cause, input.rules.recovery, streak, input.now);

      if (holdSeconds !== null) {
        input.backoff.hold(pool, brandSchemas.instant.parse(input.now + holdSeconds * secondMs));
      }

      await settleAttempt({
        ...base,
        store: input.store,
        attempt: attempt.id,
        forced: pickRefusedFailure(refused.cause, holdSeconds),
        sessionStopped: true,
        refusal: refused.refusal,

        // a session recorded since, by another start of the same attempt, keeps it alive
        seen: { atcSession: attempt.atcSession },
        rules: input.rules,
        spawn: input.spawn,
      });

      return {
        kind: 'fault',
        fault: 'spawn-refused',
        attempt: attempt.id,
        item: attempt.item,
        cause: refused.cause,
        reason: refused.reason,
      };
    })
    .exhaustive();
}

const minuteMs = 60_000;

// How long a refusal holds the pool back, or null when the refusal keeps no attempt back: a
// refusal of another cause, or an unreachable host that has refused for over its give-up time.
function pickHoldSeconds(
  cause: 'capacity' | 'host-unavailable' | 'other',
  recovery: RecoveryRules,
  streak: HostRefusalStreak | null,
  now: Instant,
): number | null {
  if (cause === 'capacity') {
    return recovery.capacity.holdSeconds;
  }

  if (cause === 'other' || streak === null) {
    return null;
  }

  const host = recovery.hostUnavailable;

  return now - streak.since > host.giveUpMinutes * minuteMs
    ? null
    : Math.min(host.firstWaitSeconds * 2 ** (streak.count - 1), host.maxWaitSeconds);
}

// A refusal that holds the pool back keeps no attempt. An unreachable host past its give-up time
// fails the attempt as a host failure; any other refusal fails it as `spawn-refused`.
function pickRefusedFailure(
  cause: 'capacity' | 'host-unavailable' | 'other',
  holdSeconds: number | null,
): 'no-capacity' | 'host-unavailable' | 'spawn-refused' {
  if (holdSeconds !== null) {
    return 'no-capacity';
  }

  return cause === 'host-unavailable' ? 'host-unavailable' : 'spawn-refused';
}
