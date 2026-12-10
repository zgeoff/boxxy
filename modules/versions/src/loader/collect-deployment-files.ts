import type { DeploymentFileRef } from '@boxxy/engine';
import type { CheckedDeployment } from '@boxxy/kit';
import { isRecord } from '@zgeoff/std';
import { z } from 'zod';

// The kit marks a `deploymentFile()` setting in its JSON Schema, so the walk reads the mark there,
// beside the recipe's value at the same place.
export function collectDeploymentFiles(checked: CheckedDeployment): DeploymentFileRef[] {
  return [...checked.recipes.values()].flatMap((recipe) =>
    collectMarkedPaths(
      z.toJSONSchema(recipe.worker.settings, { io: 'input', unrepresentable: 'any' }),
      recipe.settings,
    ).map((path) => ({ recipe: recipe.name, path })),
  );
}

function collectMarkedPaths(schema: unknown, value: unknown): string[] {
  if (!isRecord(schema)) {
    return [];
  }

  if (schema['deploymentFile'] === true) {
    return typeof value === 'string' ? [value] : [];
  }

  const branches = [schema['anyOf'], schema['oneOf'], schema['allOf']].flatMap((members) =>
    Array.isArray(members) ? members.flatMap((member) => collectMarkedPaths(member, value)) : [],
  );

  const properties = schema['properties'];

  const fields =
    isRecord(properties) && isRecord(value)
      ? Object.entries(properties).flatMap(([field, member]) =>
          collectMarkedPaths(member, value[field]),
        )
      : [];

  const items =
    Array.isArray(value) && isRecord(schema['items'])
      ? value.flatMap((element) => collectMarkedPaths(schema['items'], element))
      : [];

  return [...new Set([...branches, ...fields, ...items])];
}
