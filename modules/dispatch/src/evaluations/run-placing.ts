import type { Evaluator, FlowFault, Result, Version } from '@boxxy/engine';
import invariant from 'tiny-invariant';
import type { StoredItem, WantedRun } from '../types.ts';
import type { UnplacedRun } from './collect-wanted-runs.ts';

// Places each run in the live version's evaluator.
export async function runPlacing(
  evaluator: Pick<Evaluator, 'order'>,
  live: Version,
  item: StoredItem,
  runs: readonly UnplacedRun[],
): Promise<Result<WantedRun[], FlowFault>> {
  if (runs.length === 0) {
    return { ok: true, value: [] };
  }

  const places = await evaluator.order({
    version: live.hash,
    runs: runs.map((run) => ({
      fields: run.fields,
      view: {
        item: item.fields,
        step: run.step,
        recipe: run.recipe,
        wantedAt: run.wantedAt,
        filedAt: item.filedAt,
      },
    })),
  });

  if (!places.ok) {
    return places;
  }

  return {
    ok: true,
    value: runs.map((run, index) => {
      const place = places.value[index];

      invariant(place !== undefined, `the evaluator placed no run ${run.key}`);

      return { ...run, pool: place.pool, sortKey: place.sortKey };
    }),
  };
}
