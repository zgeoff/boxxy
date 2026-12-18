import { claimNext, readAttempt, runAttemptTick } from '@boxxy/dispatch';
import type { DispatchStore } from '@boxxy/dispatch';
import { buildMockStartRequest } from '@boxxy/dispatch/test-utils/build-mock-start-request';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { definePool } from '@boxxy/kit';
import invariant from 'tiny-invariant';

export interface ReturnedAttempt {
  // ms since the epoch, of the claim and the refused start
  readonly nowMs: number;
}

// Claims the first wanted run in one pool, and the worker refuses its start because its host is
// unavailable, so dispatch returns the attempt. Answers the attempt's ID.
export async function seedReturnedAttempt(
  store: DispatchStore,
  input: ReturnedAttempt,
): Promise<string> {
  const claimed = await claimNext({
    store,
    policy: { limits: [], pools: [definePool({ name: 'all', takes: {}, order: () => [] })] },
    readWorkerPlugin: () => ({ plugin: 'writing', settings: {} }),
    now: input.nowMs,
  });

  invariant(claimed.kind === 'claimed', 'the claim took no run');

  const attempt = await readAttempt(store, claimed.attemptId);

  await runAttemptTick({
    store,
    worker: createScriptedWorker({
      starts: [{ kind: 'refused', cause: 'host-unavailable', reason: 'the clone failed' }],
      readings: [],
    }),
    attempt,
    timeoutMinutes: null,
    now: input.nowMs,
    plugin: 'writing',
    pluginSettings: {},
    readStartRequest: () =>
      Promise.resolve(buildMockStartRequest({ attemptId: claimed.attemptId })),
    parseOutcome: (_attempt, _outcome, value) => Promise.resolve({ ok: true, value }),
  });

  return claimed.attemptId;
}
