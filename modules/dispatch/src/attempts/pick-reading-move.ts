import type { Reading } from '@boxxy/model';
import { match } from 'ts-pattern';
import type { StoredAttempt } from '../types.ts';
import { pickUsage } from './pick-usage.ts';
import type { AttemptMove } from './types.ts';

export interface ReadingMoveInput {
  readonly attempt: StoredAttempt;
  readonly reading: Reading;

  // the recipe's; null for no timeout
  readonly timeoutMinutes: number | null;

  // ms since the epoch
  readonly now: number;
}

// A committed cancel stops the attempt whatever the worker reports, and keeps only the reading's
// usage. A reconciling attempt gets its start again, whose answer carries the session and what the
// worker recorded, until its timeout. Past it, the attempt ends with what the worker reports.
export function pickReadingMove(input: ReadingMoveInput): AttemptMove {
  const attempt = input.attempt;

  if (attempt.cancelled) {
    return {
      kind: 'stop',
      settled: { kind: 'cancelled' },
      usage:
        input.reading.kind === 'gone'
          ? attempt.usage
          : pickUsage(attempt.usage, input.reading.usage),
    };
  }

  if (attempt.state === 'reconciling' && isFinished(input.reading) && !isTimedOut(input)) {
    return { kind: 'start-again' };
  }

  return match(input.reading)
    .returnType<AttemptMove>()
    .with({ kind: 'going' }, (going) => {
      const usage = pickUsage(attempt.usage, going.usage);

      if (isTimedOut(input)) {
        return { kind: 'stop', settled: { kind: 'timed-out' }, usage };
      }

      if (attempt.state === 'reconciling') {
        return { kind: 'start-again' };
      }

      return { kind: 'keep-going', usage, lastActivityAt: going.lastActivityAt };
    })
    .with({ kind: 'done' }, (done) => ({
      kind: 'close',
      outcome: done.outcome,
      value: done.value,
      usage: pickUsage(attempt.usage, done.usage),
      touched: done.touched ?? [],
    }))
    .with({ kind: 'failed' }, (failed) => ({
      kind: 'fail',
      cause: failed.reason,
      usage: pickUsage(attempt.usage, failed.usage),
      touched: failed.touched ?? [],
    }))
    .with({ kind: 'not-now' }, (stopped) => ({
      kind: 'return',
      reason: 'not-now',
      detail: stopped.reason,
      usage: pickUsage(attempt.usage, stopped.usage),
      backoff: true,
    }))
    .with({ kind: 'gone' }, () => {
      if (attempt.state !== 'reconciling') {
        return {
          kind: 'return',
          reason: 'lost',
          detail: null,
          usage: attempt.usage,
          backoff: false,
        };
      }

      if (isTimedOut(input)) {
        return { kind: 'stop', settled: { kind: 'timed-out' }, usage: attempt.usage };
      }

      return { kind: 'start-again' };
    })
    .exhaustive();
}

function isFinished(reading: Reading): boolean {
  return reading.kind !== 'going' && reading.kind !== 'gone';
}

// The time counts from the start, or from the claim while the start's answer is unknown.
function isTimedOut(input: ReadingMoveInput): boolean {
  if (input.timeoutMinutes === null) {
    return false;
  }

  const startedAt = input.attempt.startedAt ?? input.attempt.claimedAt;

  return input.now >= startedAt + input.timeoutMinutes * 60_000;
}
