import type { Intent } from '@boxxy/engine';
import invariant from 'tiny-invariant';
import type { RecipeRanWith, WantedRun, WantedTime } from '../types.ts';
import { buildFieldBag } from './build-field-bag.ts';

export interface WantedRunsInput {
  readonly item: {
    readonly type: string;
    readonly fields: Readonly<Record<string, unknown>>;
  };
  readonly runsOn: 'live' | 'draft';

  // the evaluation's intents; only a `wanted` start gets a wanted run
  readonly intents: readonly Intent[];

  // the recipes of the item's version, for each run's worker
  readonly recipes: readonly { readonly name: string; readonly worker: string }[];

  // what each recipe of the item's version fixes for an attempt, by recipe name
  readonly ranWith: Readonly<Record<string, RecipeRanWith>>;

  // the time each of the item's keys was first wanted, from the store
  readonly wantedTimes: readonly WantedTime[];

  // ms since the epoch
  readonly now: number;
}

// a wanted run before the live version's evaluator puts it in a pool
export type UnplacedRun = Omit<WantedRun, 'pool' | 'sortKey'>;

// Builds a wanted run for each wanted start, with its field bag and its wanted time.
export function collectWantedRuns(input: WantedRunsInput): UnplacedRun[] {
  return input.intents.flatMap((intent) => {
    if (intent.kind !== 'start' || intent.state !== 'wanted') {
      return [];
    }

    const recipe = input.recipes.find((candidate) => candidate.name === intent.recipe);
    const ranWith = input.ranWith[intent.recipe];

    invariant(
      recipe && ranWith,
      `the version lacks the recipe ${intent.recipe} that its flow started`,
    );

    return [
      {
        key: intent.key,
        step: intent.step,
        recipe: intent.recipe,
        input: intent.input,
        continues: intent.continues,
        fields: buildFieldBag({
          itemType: input.item.type,
          itemFields: input.item.fields,
          startFields: intent.fields,
          step: intent.step,
          recipe: intent.recipe,
          worker: recipe.worker,
          runsOn: input.runsOn,
        }),
        itemType: input.item.type,
        try: input.runsOn === 'draft',
        ranWith,
        wantedAt: input.wantedTimes.find((time) => time.key === intent.key)?.wantedAt ?? input.now,
      },
    ];
  });
}
