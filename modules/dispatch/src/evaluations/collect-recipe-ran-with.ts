import { contentHash, hashBytes } from '@boxxy/content-hash';
import type { Version } from '@boxxy/engine';
import { z } from 'zod';
import type { RecipeRanWith } from '../types.ts';
import { collectRecipeFiles } from '../utils/collect-recipe-files.ts';

// What each recipe of the version fixes for an attempt, by recipe name: the hash over its worker,
// settings and rules, and the content hash of each deployment file its settings name.
export function collectRecipeRanWith(version: Version): Record<string, RecipeRanWith> {
  const encoder = new TextEncoder();

  return Object.fromEntries(
    version.manifest.recipes.map((recipe) => {
      const files = collectRecipeFiles(version, recipe.name);

      const ranWith: RecipeRanWith = {
        recipeHash: contentHash({
          worker: recipe.worker,
          runs: recipe.runs,
          settings: z.json().parse(recipe.settings ?? null),
          attempts: recipe.attempts,
          returnedMax: recipe.returnedMax,
          again: [...recipe.again],
          timeoutMinutes: recipe.timeoutMinutes,
        }),
        worker: recipe.worker,
        function: recipe.runs,
        inputs: Object.fromEntries(
          Object.entries(files).map(([path, text]) => [path, hashBytes(encoder.encode(text))]),
        ),
      };

      return [recipe.name, ranWith];
    }),
  );
}
