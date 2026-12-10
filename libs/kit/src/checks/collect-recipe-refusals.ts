import type { Plugin } from '../types.ts';
import type { Fault } from './types.ts';

export interface JudgedRecipe {
  readonly step: string;
  readonly worker: string;
  readonly settings: unknown;
}

// A recipe as a version's manifest holds it, by name.
export interface HostedRecipe extends JudgedRecipe {
  readonly name: string;

  // the function or process a `fn` or `proc` recipe runs; null for any other worker
  readonly runs: string | null;
}

// The part of a server install's plug-in that judges a recipe, such as an agent out of scope.
export interface RecipeJudge {
  readonly plugin: Plugin;

  // a reason refuses the recipe; null takes it
  readonly refuseRecipe?: (recipe: JudgedRecipe) => string | null;
}

// Asks the plug-in that hosts each recipe's worker, function or process to judge the recipe, for a
// server's put to run after the check passes.
export function collectRecipeRefusals(
  recipes: readonly HostedRecipe[],
  judges: readonly RecipeJudge[],
): readonly Fault[] {
  return recipes.flatMap((recipe) => {
    const judge = judges.find((candidate) => isHostedBy(recipe, candidate.plugin));

    const reason =
      judge?.refuseRecipe?.({
        step: recipe.step,
        worker: recipe.worker,
        settings: recipe.settings,
      }) ?? null;

    return reason === null ? [] : [{ kind: 'recipe-refused', recipe: recipe.name, reason }];
  });
}

// `fn` and `proc` are the kit's generic workers, which run a function or a process by its name.
function isHostedBy(recipe: HostedRecipe, plugin: Plugin): boolean {
  if (recipe.worker === 'fn') {
    return (plugin.functions ?? []).some((handle) => handle.name === recipe.runs);
  }

  if (recipe.worker === 'proc') {
    return (plugin.processes ?? []).some((handle) => handle.name === recipe.runs);
  }

  return (plugin.workers ?? []).some((hosted) => hosted.name === recipe.worker);
}
