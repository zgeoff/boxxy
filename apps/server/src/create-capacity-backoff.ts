import type { CapacityBackoff, HostRefusalStreak, Instant, PoolName } from '@boxxy/model';

// The runner's memory of the pools that a host refused, and of each pool's refusals in a row from
// an unreachable host. It lives in the process: a restart forgets it, and the next refusal holds
// the pool again. A second hold keeps the later end.
export function createCapacityBackoff(): CapacityBackoff {
  const until = new Map<PoolName, Instant>();
  const streaks = new Map<PoolName, HostRefusalStreak>();

  return {
    hold: (pool, end) => {
      const held = until.get(pool);
      const later = held !== undefined && held > end ? held : end;

      until.set(pool, later);
    },
    listHeld: (now) => [...until].filter(([, end]) => end > now).map(([pool]) => pool),
    noteHostRefusal: (pool, now) => {
      const streak = streaks.get(pool);
      const next = { count: (streak?.count ?? 0) + 1, since: streak?.since ?? now };

      streaks.set(pool, next);

      return next;
    },
    clearHostRefusals: (pool) => {
      streaks.delete(pool);
    },
  };
}
