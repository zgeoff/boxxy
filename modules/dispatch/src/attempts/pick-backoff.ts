import type { PoolBackoff } from '../types.ts';

const firstBackoffMs = 60_000;
const longestBackoffMs = 15 * 60_000;

// One return starts a pool's back-off at 1 minute, and each return in a row doubles it, up to 15
// minutes.
export function pickBackoff(previous: PoolBackoff | undefined, now: number): PoolBackoff {
  const returns = (previous?.returns ?? 0) + 1;

  return {
    returns,
    until: now + Math.min(firstBackoffMs * 2 ** (returns - 1), longestBackoffMs),
  };
}
