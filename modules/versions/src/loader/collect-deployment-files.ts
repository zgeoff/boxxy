import type { DeploymentFileRef } from '@boxxy/engine';
import type { AnyRecipe } from '@boxxy/kit';
import { isRecord } from '@zgeoff/std';
import { z } from 'zod';

type RecipeSettings = Pick<AnyRecipe, 'name' | 'settings'> & {
  readonly worker: Pick<AnyRecipe['worker'], 'settings'>;
};

// Walks each recipe's settings beside its worker's settings schema, and collects the value at each
// place that `deploymentFile()` marks. At a union, it walks only the first branch that accepts the
// value, as zod's own parse picks it.
export function collectDeploymentFiles(recipes: Iterable<RecipeSettings>): DeploymentFileRef[] {
  return [...recipes].flatMap((recipe) =>
    [...new Set(collectMarkedPaths(recipe.worker.settings, recipe.settings))].map((path) => ({
      recipe: recipe.name,
      path,
    })),
  );
}

function collectMarkedPaths(schema: z.core.$ZodType, value: unknown): string[] {
  if (z.globalRegistry.get(schema)?.['deploymentFile'] === true) {
    return typeof value === 'string' ? [value] : [];
  }

  if (schema instanceof z.ZodObject) {
    return isRecord(value)
      ? Object.entries<unknown>(schema.shape).flatMap(([field, member]) =>
          member instanceof z.core.$ZodType ? collectMarkedPaths(member, value[field]) : [],
        )
      : [];
  }

  if (schema instanceof z.ZodArray) {
    return Array.isArray(value)
      ? value.flatMap((element) => collectMarkedPaths(schema.element, element))
      : [];
  }

  if (schema instanceof z.ZodTuple) {
    return Array.isArray(value) ? collectTuplePaths(schema, value) : [];
  }

  if (schema instanceof z.ZodRecord) {
    return isRecord(value)
      ? Object.values(value).flatMap((member) => collectMarkedPaths(schema.valueType, member))
      : [];
  }

  if (schema instanceof z.ZodUnion) {
    const branch = schema.options.find((option) => z.safeParse(option, value).success);

    return branch === undefined ? [] : collectMarkedPaths(branch, value);
  }

  if (schema instanceof z.ZodIntersection) {
    return [
      ...collectMarkedPaths(schema.def.left, value),
      ...collectMarkedPaths(schema.def.right, value),
    ];
  }

  if (schema instanceof z.ZodPipe) {
    return collectMarkedPaths(schema.def.in, value);
  }

  if (schema instanceof z.ZodDefault || schema instanceof z.ZodPrefault) {
    const defaulted = value === undefined ? schema.def.defaultValue : value;

    return collectMarkedPaths(schema.def.innerType, defaulted);
  }

  if (
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodNullable ||
    schema instanceof z.ZodNonOptional ||
    schema instanceof z.ZodReadonly ||
    schema instanceof z.ZodCatch
  ) {
    return collectMarkedPaths(schema.def.innerType, value);
  }

  if (schema instanceof z.ZodLazy) {
    return collectMarkedPaths(schema.unwrap(), value);
  }

  return [];
}

function collectTuplePaths(schema: z.ZodTuple, value: readonly unknown[]): string[] {
  // An omitted slot still takes its item's default, so walk every item as well as every value.
  const length = Math.max(value.length, schema.def.items.length);

  return Array.from({ length }, (_, index) => schema.def.items[index] ?? schema.def.rest).flatMap(
    (member, index) => (member === null ? [] : collectMarkedPaths(member, value[index])),
  );
}
