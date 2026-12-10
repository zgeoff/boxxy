import type { AnyPool, SortKey } from '@boxxy/kit';
import { z } from 'zod';
import { describeThrown } from '../describe-thrown.ts';
import type { FlowFault, OrderedRun, Result, RunPlace } from '../types.ts';
import { isMatched } from './is-matched.ts';

// Puts each run in the first pool whose `takes` matches its bag, with that pool's `order` for it. An
// order that throws, or answers no sort key, places no run.
export function collectPlaces(
  pools: readonly AnyPool[],
  runs: readonly OrderedRun[],
): Result<RunPlace[], FlowFault> {
  try {
    return { ok: true, value: runs.map((run) => pickPlace(pools, run)) };
  } catch (error) {
    return { ok: false, failure: { kind: 'threw', message: describeThrown(error) } };
  }
}

const sortKeySchema = z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).readonly();

// A pool's `order` takes a run typed by the pool's own match, which no general type fills, so it is
// called untyped and its answer parsed.
function pickPlace(pools: readonly AnyPool[], run: OrderedRun): RunPlace {
  const pool = pools.find((candidate) => isMatched(candidate.takes, run.fields));

  if (pool === undefined) {
    return { pool: null, sortKey: null };
  }

  const sortKey: SortKey = sortKeySchema.parse(Reflect.apply(pool.order, undefined, [run.view]));

  return { pool: pool.name, sortKey };
}
