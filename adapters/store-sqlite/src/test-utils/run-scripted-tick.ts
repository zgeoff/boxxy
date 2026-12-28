import { readAttempt, runAttemptTick } from '@boxxy/dispatch';
import type { DispatchStore } from '@boxxy/dispatch';
import { buildMockStartRequest } from '@boxxy/dispatch/test-utils/build-mock-start-request';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';

export interface ScriptedTick {
  readonly attemptId: string;

  // ms since the epoch
  readonly nowMs: number;

  // what the worker answers during the tick
  readonly script: Parameters<typeof createScriptedWorker>[0];
}

// Runs one tick of the stored attempt against a worker that answers from the script.
export async function runScriptedTick(store: DispatchStore, input: ScriptedTick): Promise<void> {
  await runAttemptTick({
    store,
    worker: createScriptedWorker(input.script),
    attempt: await readAttempt(store, input.attemptId),
    timeoutMinutes: null,
    now: input.nowMs,
    plugin: 'writing',
    pluginSettings: {},
    readStartRequest: () => Promise.resolve(buildMockStartRequest({ attemptId: input.attemptId })),
    parseOutcome: (_attempt, _outcome, value) => Promise.resolve({ ok: true, value }),
  });
}
