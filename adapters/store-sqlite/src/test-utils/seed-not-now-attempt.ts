import type { DispatchStore } from '@boxxy/dispatch';
import { runScriptedTick } from './run-scripted-tick.ts';
import { seedStartingAttempt } from './seed-starting-attempt.ts';

// Claims the first wanted run at `nowMs`, in ms since the epoch, and its worker refuses the start as
// `not-now`, so dispatch returns the attempt. Answers the attempt's ID.
export async function seedNotNowAttempt(store: DispatchStore, nowMs: number): Promise<string> {
  const attemptId = await seedStartingAttempt(store, nowMs);

  await runScriptedTick(store, {
    attemptId,
    nowMs,
    script: {
      starts: [{ kind: 'refused', cause: 'not-now', reason: 'the host is down' }],
      readings: [],
    },
  });

  return attemptId;
}
