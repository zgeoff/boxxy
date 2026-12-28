import { claimNext, readAttempt, runAttemptTick } from '@boxxy/dispatch';
import type { DispatchStore } from '@boxxy/dispatch';
import { buildMockStartRequest } from '@boxxy/dispatch/test-utils/build-mock-start-request';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { definePool } from '@boxxy/kit';
import type { ReturnReason } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';

export interface ReturnedAttempt {
  // ms since the epoch, of the claim and each call to the worker
  readonly nowMs: number;
  readonly reason: ReturnReason;
}

// Claims the first wanted run in one pool, and dispatch returns its attempt: `not-now` refuses the
// start, and `lost` starts the attempt and then has no trace of it. Answers the attempt's ID.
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

  await match(input.reason)
    .with('not-now', () =>
      runTick(store, claimed.attemptId, input.nowMs, {
        starts: [{ kind: 'refused', cause: 'not-now', reason: 'the host is down' }],
        readings: [],
      }),
    )
    .with('lost', async () => {
      await runTick(store, claimed.attemptId, input.nowMs, {
        starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
        readings: [],
      });

      await runTick(store, claimed.attemptId, input.nowMs, {
        starts: [],
        readings: [{ kind: 'gone' }],
      });
    })
    .exhaustive();

  return claimed.attemptId;
}

async function runTick(
  store: DispatchStore,
  attemptId: string,
  nowMs: number,
  script: Parameters<typeof createScriptedWorker>[0],
): Promise<void> {
  await runAttemptTick({
    store,
    worker: createScriptedWorker(script),
    attempt: await readAttempt(store, attemptId),
    timeoutMinutes: null,
    now: nowMs,
    plugin: 'writing',
    pluginSettings: {},
    readStartRequest: () => Promise.resolve(buildMockStartRequest({ attemptId })),
    parseOutcome: (_attempt, _outcome, value) => Promise.resolve({ ok: true, value }),
  });
}
