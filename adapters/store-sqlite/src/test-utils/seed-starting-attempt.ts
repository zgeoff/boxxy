import { claimNext } from '@boxxy/dispatch';
import type { DispatchStore } from '@boxxy/dispatch';
import { definePool } from '@boxxy/kit';
import invariant from 'tiny-invariant';

// Claims the first wanted run in one pool at `nowMs`, in ms since the epoch, so the store holds a
// `starting` attempt. Answers the attempt's ID.
export async function seedStartingAttempt(store: DispatchStore, nowMs: number): Promise<string> {
  const claimed = await claimNext({
    store,
    policy: { limits: [], pools: [definePool({ name: 'all', takes: {}, order: () => [] })] },
    readWorkerPlugin: () => ({ plugin: 'writing', settings: {} }),
    now: nowMs,
  });

  invariant(claimed.kind === 'claimed', 'the claim took no run');

  return claimed.attemptId;
}
