import type { Plugin } from '../types.ts';
import type { CheckedDeployment, Fault } from './types.ts';

export interface JudgedRecipe {
  readonly step: string;
  readonly worker: string;
  readonly settings: unknown;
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
  deployment: CheckedDeployment,
  judges: readonly RecipeJudge[],
): readonly Fault[] {
  return [...deployment.recipes.values()].flatMap((recipe) => {
    const worker = recipe.worker;

    const judge = judges.find((candidate) => {
      const plugin = candidate.plugin;

      if ('function' in worker && typeof worker.function === 'string') {
        return (plugin.functions ?? []).some((handle) => handle.name === worker.function);
      }

      if ('process' in worker && typeof worker.process === 'string') {
        return (plugin.processes ?? []).some((handle) => handle.name === worker.process);
      }

      return (plugin.workers ?? []).some((hosted) => hosted.name === worker.name);
    });

    const reason =
      judge?.refuseRecipe?.({
        step: recipe.step.name,
        worker: worker.name,
        settings: recipe.settings,
      }) ?? null;

    return reason === null ? [] : [{ kind: 'recipe-refused', recipe: recipe.name, reason }];
  });
}
