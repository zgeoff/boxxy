import type { Intent } from '@boxxy/engine';
import type { AnyPool, AnyRecipe, SortKey } from '@boxxy/kit';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import type { FieldBag, WantedRun } from '../types.ts';
import { isMatched } from '../utils/is-matched.ts';
import { buildFieldBag } from './build-field-bag.ts';

export interface WantedRunsInput {
  readonly item: {
    readonly key: string;
    readonly type: string;
    readonly fields: Readonly<Record<string, unknown>>;

    // ms since the epoch
    readonly filedAt: number;
  };
  readonly runsOn: 'live' | 'draft';

  // the evaluation's intents; only a `wanted` start gets a wanted run
  readonly intents: readonly Intent[];

  // the recipes of the item's version, for each run's worker
  readonly recipes: readonly AnyRecipe[];

  // the live version's pools, in its order
  readonly pools: readonly AnyPool[];

  // the item's stored wanted runs, whose keys keep their `wantedAt`
  readonly stored: readonly WantedRun[];

  // ms since the epoch
  readonly now: number;
}

// Builds a wanted run for each wanted start, with its field bag, its pool and its sort key. It
// calls each pool's `order`, which is deployment code, so it runs where the evaluation runs.
export function collectWantedRuns(input: WantedRunsInput): WantedRun[] {
  return input.intents.flatMap((intent) => {
    if (intent.kind !== 'start' || intent.state !== 'wanted') {
      return [];
    }

    const recipe = input.recipes.find((candidate) => candidate.name === intent.recipe);

    invariant(recipe, `the version lacks the recipe ${intent.recipe} that its flow started`);

    const fields = buildFieldBag({
      itemType: input.item.type,
      itemFields: input.item.fields,
      startFields: intent.fields,
      step: intent.step,
      recipe: intent.recipe,
      worker: recipe.worker.name,
      runsOn: input.runsOn,
    });

    const wantedAt =
      input.stored.find((stored) => stored.key === intent.key)?.wantedAt ?? input.now;

    return [
      {
        item: input.item.key,
        key: intent.key,
        step: intent.step,
        recipe: intent.recipe,
        input: intent.input,
        continues: intent.continues,
        fields,
        wantedAt,
        ...pickPlace(input.pools, fields, {
          item: input.item.fields,
          step: intent.step,
          recipe: intent.recipe,
          wantedAt,
          filedAt: input.item.filedAt,
        }),
      },
    ];
  });
}

interface OrderedRun {
  readonly item: Readonly<Record<string, unknown>>;
  readonly step: string;
  readonly recipe: string;
  readonly wantedAt: number;
  readonly filedAt: number;
}

const sortKeySchema = z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).readonly();

// A run sits in the first pool that takes it. A pool's `order` takes a run typed by the pool's own
// match, which no general type fills, so it is called untyped and its answer parsed.
function pickPlace(
  pools: readonly AnyPool[],
  fields: FieldBag,
  run: OrderedRun,
): { readonly pool: string | null; readonly sortKey: SortKey | null } {
  const pool = pools.find((candidate) => isMatched(candidate.takes, fields));

  if (pool === undefined) {
    return { pool: null, sortKey: null };
  }

  return {
    pool: pool.name,
    sortKey: sortKeySchema.parse(Reflect.apply(pool.order, undefined, [run])),
  };
}
