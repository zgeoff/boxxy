import type { Instant, PoolName } from '../types.ts';

// The pools that the runner gives no pick in, after the worker refused a session for capacity.
export interface CapacityBackoff {
  hold: (pool: PoolName, until: Instant) => void;

  // each pool whose `until` is after `now`
  listHeld: (now: Instant) => readonly PoolName[];

  // counts one more refusal of the pool's host as unreachable; `since` is the time of the first
  // refusal of the streak
  noteHostRefusal: (pool: PoolName, now: Instant) => HostRefusalStreak;

  // ends the pool's streak, after a spawn that started a session
  clearHostRefusals: (pool: PoolName) => void;
}

export interface HostRefusalStreak {
  readonly count: number;
  readonly since: Instant;
}
