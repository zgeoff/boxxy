import type { AnyStep, AnyWorker, Recipe } from '../types.ts';

// A worker that serves one step, such as `fn` of a function, must serve the recipe's step. An
// extended step keeps its base's name, so a function of the base serves it too.
type ServedBy<W extends AnyWorker, S extends AnyStep> = W extends { readonly step: AnyStep }
  ? { readonly step: { readonly name: S['name'] } }
  : unknown;

type RecipeDeclaration<S extends AnyStep, W extends AnyWorker> = Omit<
  Recipe<S, W>,
  'step' | 'worker'
> & { readonly worker: W & ServedBy<W, S> };

export function defineRecipe<S extends AnyStep, W extends AnyWorker>(
  step: S,
  recipe: RecipeDeclaration<NoInfer<S>, W>,
): Recipe<S, W> {
  return { returnedMax: 10, ...recipe, step };
}
