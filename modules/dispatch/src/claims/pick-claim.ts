import type { AnyLimit } from '@boxxy/kit';
import type { Policy, PoolBackoff, StoredWantedRun } from '../types.ts';
import { compareSortKeys } from '../utils/compare-sort-keys.ts';
import { isMatched } from '../utils/is-matched.ts';

export interface ClaimInput {
  readonly policy: Policy;
  readonly runs: readonly StoredWantedRun[];

  // the seats held, by limit name
  readonly seatCounts: ReadonlyMap<string, number>;

  // each pool's back-off, by pool name
  readonly backoffs: ReadonlyMap<string, PoolBackoff>;

  // ms since the epoch
  readonly now: number;
}

export type ClaimPick =
  | {
      readonly kind: 'claim';
      readonly run: StoredWantedRun;
      readonly pool: string;

      // the limits the run takes a seat in
      readonly seats: readonly string[];
    }
  | {
      readonly kind: 'none';
      readonly waiting: number;
      readonly blocked: readonly { readonly limit: string; readonly waiting: number }[];
    };

// Walks the pools in the policy's order, and each pool's runs in ascending sort key, and picks the
// first run that every limit counting it has a free seat for. A run of a stale item, of no pool the
// policy lists, or of a pool whose back-off has not ended, is never picked.
export function pickClaim(input: ClaimInput): ClaimPick {
  const blocked = new Map<string, number>();

  for (const pool of input.policy.pools) {
    if ((input.backoffs.get(pool.name)?.until ?? 0) > input.now) {
      continue;
    }

    const queue = input.runs
      .filter((run) => !run.stale && run.pool === pool.name)
      .toSorted(compareRuns);

    for (const run of queue) {
      const counting = input.policy.limits.filter((limit) => isMatched(limit.counts, run.fields));
      const full = counting.filter((limit) => !hasFreeSeat(limit, input.seatCounts));

      if (full.length === 0) {
        return { kind: 'claim', run, pool: pool.name, seats: counting.map((limit) => limit.name) };
      }

      for (const limit of full) {
        blocked.set(limit.name, (blocked.get(limit.name) ?? 0) + 1);
      }
    }
  }

  return {
    kind: 'none',
    waiting: input.runs.length,
    blocked: [...blocked].map(([limit, waiting]) => ({ limit, waiting })),
  };
}

// Runs with equal sort keys go oldest wanted first, then by item and key, so two claims over the
// same rows pick the same run.
function compareRuns(left: StoredWantedRun, right: StoredWantedRun): number {
  return (
    compareSortKeys(left.sortKey ?? [], right.sortKey ?? []) ||
    left.wantedAt - right.wantedAt ||
    compareText(left.item, right.item) ||
    compareText(left.key, right.key)
  );
}

function compareText(left: string, right: string): number {
  if (left === right) {
    return 0;
  }

  return left < right ? -1 : 1;
}

function hasFreeSeat(limit: AnyLimit, seatCounts: ReadonlyMap<string, number>): boolean {
  return (seatCounts.get(limit.name) ?? 0) < limit.max;
}
