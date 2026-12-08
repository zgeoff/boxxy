import { drainMicrotasks } from 'bun:jsc';
import type { Drain } from './types.ts';

// Runs every queued microtask now, and every microtask those queue. Bun only.
export const drainSync: Drain = () => {
  drainMicrotasks();
};

const realSetImmediate = globalThis.setImmediate;

// Waits one macrotask turn: the runtime drains the whole microtask queue before it. Portable to
// Node. Captured at import, so a guard that removes the global for the flow leaves it working.
export const drainMacrotask: Drain = () =>
  new Promise<void>((resolve) => realSetImmediate(resolve));

// Awaits a fixed count of microtask ticks: the naive drain.
export function buildCountedDrain(ticks: number): Drain {
  return async () => {
    for (let tick = 0; tick < ticks; tick += 1) {
      await Promise.resolve();
    }
  };
}
