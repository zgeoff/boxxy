import type { AnyFlow, AnyItemType, AnyRecipe, AnyStep } from '../types.ts';

interface Bindings {
  readonly steps: ReadonlyMap<string, AnyStep>;
  readonly recipes: ReadonlyMap<string, AnyRecipe>;
  readonly flows: ReadonlyMap<string, AnyFlow>;
  readonly itemTypes: ReadonlyMap<string, AnyItemType>;
}

// Points each recipe, flow and constant `flow` at the declaration that holds its name, so an
// extended step takes its base's place in a plug-in's own recipes and flows too.
export function resolveBindings(bindings: Bindings): Bindings {
  const steps = bindings.steps;
  const recipes = toBoundMap(bindings.recipes, (recipe) => toBoundRecipe(recipe, steps));
  const flows = toBoundMap(bindings.flows, (flow) => toBoundFlow(flow, steps, recipes));
  const itemTypes = toBoundMap(bindings.itemTypes, (itemType) => toBoundItemType(itemType, flows));

  return { steps, recipes, flows, itemTypes };
}

function toBoundMap<T>(map: ReadonlyMap<string, T>, toBound: (value: T) => T): Map<string, T> {
  return new Map([...map].map(([name, value]): [string, T] => [name, toBound(value)]));
}

function toBoundRecipe(recipe: AnyRecipe, steps: ReadonlyMap<string, AnyStep>): AnyRecipe {
  const step = steps.get(recipe.step.name) ?? recipe.step;

  return step === recipe.step ? recipe : { ...recipe, step };
}

function toBoundFlow(
  flow: AnyFlow,
  steps: ReadonlyMap<string, AnyStep>,
  recipes: ReadonlyMap<string, AnyRecipe>,
): AnyFlow {
  const boundSteps = toBoundRecord(flow.steps, steps);
  const boundRecipes = toBoundRecord(flow.recipes, recipes);

  if (boundSteps === flow.steps && boundRecipes === flow.recipes) {
    return flow;
  }

  return { ...flow, steps: boundSteps, recipes: boundRecipes };
}

// the same record when every entry already holds its declaration
function toBoundRecord<T extends { readonly name: string }>(
  record: Readonly<Record<string, T>>,
  byName: ReadonlyMap<string, T>,
): Readonly<Record<string, T>> {
  const entries = Object.entries(record);

  const bound = entries.map(([handle, value]): [string, T] => [
    handle,
    byName.get(value.name) ?? value,
  ]);

  return bound.every(([, value], index) => value === entries[index]?.[1])
    ? record
    : Object.fromEntries(bound);
}

function toBoundItemType(itemType: AnyItemType, flows: ReadonlyMap<string, AnyFlow>): AnyItemType {
  if (itemType.flow === undefined) {
    return itemType;
  }

  const flow = flows.get(itemType.flow.name) ?? itemType.flow;

  return flow === itemType.flow ? itemType : { ...itemType, flow };
}
