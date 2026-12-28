import type { DispatchStore } from '@boxxy/dispatch';
import { runScriptedTick } from './run-scripted-tick.ts';
import { seedStartingAttempt } from './seed-starting-attempt.ts';

// Claims the first wanted run at `nowMs`, in ms since the epoch, and its worker starts the attempt
// and then has no trace of it, so dispatch returns the attempt. Answers the attempt's ID.
export async function seedLostAttempt(store: DispatchStore, nowMs: number): Promise<string> {
  const attemptId = await seedStartingAttempt(store, nowMs);

  await runScriptedTick(store, {
    attemptId,
    nowMs,
    script: { starts: [{ kind: 'started', session: 'ses_1', recorded: {} }], readings: [] },
  });

  await runScriptedTick(store, {
    attemptId,
    nowMs,
    script: { starts: [], readings: [{ kind: 'gone' }] },
  });

  return attemptId;
}
