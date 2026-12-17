import type { DeploymentManifest, ManifestMatch } from '@boxxy/engine';
import type { CheckedDeployment, JsonSchema, Match } from '@boxxy/kit';
import { isRecord } from '@zgeoff/std';
import { z } from 'zod';
import { collectBindings } from './collect-bindings.ts';

export function buildManifest(checked: CheckedDeployment): DeploymentManifest {
  const flows = [...checked.flows.values()];

  return {
    itemTypes: [...checked.itemTypes.values()].map((itemType) => ({
      name: itemType.name,
      flow: itemType.flow?.name ?? null,
      fields: buildFieldsSchema(itemType.schema),
    })),
    recipes: [...checked.recipes.values()].map((recipe) => ({
      name: recipe.name,
      step: recipe.step.name,
      worker: recipe.worker.name,
      runs: pickRuns(recipe.worker),
      settings: recipe.settings,
      attempts: recipe.attempts,
      returnedMax: recipe.returnedMax ?? null,
      again: (recipe.again ?? []).map(String),
      timeoutMinutes: recipe.timeoutMinutes,
    })),
    reporters: collectBindings(flows),
    limits: checked.limits.map((limit) => ({
      name: limit.name,
      max: limit.max,
      counts: toManifestMatch(limit.counts),
    })),
    pools: checked.pools.map((pool) => ({ name: pool.name, takes: toManifestMatch(pool.takes) })),
    pluginSettings: Object.fromEntries(checked.settings),
    contracts: checked.contracts,
    startOutcomes: Object.fromEntries(
      [...checked.steps.values()].map((step) => [
        step.name,
        Object.fromEntries(
          Object.entries(step.outcomes).map(([outcome, schema]) => [
            outcome,
            z.toJSONSchema(schema, { target: 'draft-7', io: 'output', unrepresentable: 'any' }),
          ]),
        ),
      ]),
    ),
  };
}

// The root says `additionalProperties: false` when the schema drops unknown keys, as filing refuses
// them. A `$ref` to the root would carry that to a nested object, which filing leaves open.
function buildFieldsSchema(schema: z.ZodObject): JsonSchema {
  const fields = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });

  if (schema.def.catchall !== undefined || isRootReferred(fields)) {
    return fields;
  }

  return { ...fields, additionalProperties: false };
}

// Each keyword whose value is a schema, a list of schemas, or schemas by name. Every other keyword
// holds data, such as an example or a field name, where a `$ref` refers to nothing.
const schemaKeywords = new Set([
  'items',
  'additionalItems',
  'additionalProperties',
  'unevaluatedItems',
  'unevaluatedProperties',
  'propertyNames',
  'contains',
  'not',
  'if',
  'then',
  'else',
  'anyOf',
  'oneOf',
  'allOf',
  'prefixItems',
]);

const namedSchemaKeywords = new Set([
  'properties',
  'patternProperties',
  '$defs',
  'definitions',
  'dependentSchemas',
]);

function isRootReferred(schema: unknown): boolean {
  if (Array.isArray(schema)) {
    return schema.some((member) => isRootReferred(member));
  }

  if (!isRecord(schema)) {
    return false;
  }

  if (schema['$ref'] === '#') {
    return true;
  }

  return Object.entries(schema).some(([keyword, value]) => {
    if (schemaKeywords.has(keyword)) {
      return isRootReferred(value);
    }

    return (
      namedSchemaKeywords.has(keyword) &&
      isRecord(value) &&
      Object.values(value).some((member) => isRootReferred(member))
    );
  });
}

function pickRuns(worker: object): string | null {
  if ('function' in worker && typeof worker.function === 'string') {
    return worker.function;
  }

  if ('process' in worker && typeof worker.process === 'string') {
    return worker.process;
  }

  return null;
}

function toManifestMatch(match: Match): ManifestMatch {
  return {
    ...(match.step === undefined ? {} : { step: toNames(match.step) }),
    ...(match.recipe === undefined ? {} : { recipe: toNames(match.recipe) }),
    ...(match.worker === undefined ? {} : { worker: toNames(match.worker) }),
    ...(match.type === undefined ? {} : { type: toNames(match.type) }),
    ...(match.version === undefined ? {} : { version: match.version }),
    ...(match.item === undefined
      ? {}
      : {
          item: Object.fromEntries(
            Object.entries(match.item).map(([field, values]) => [field, toList(values)]),
          ),
        }),
  };
}

function toNames(
  named: { readonly name: string } | readonly { readonly name: string }[],
): string[] {
  return toList(named).map((member) => member.name);
}

function toList<T>(value: T | readonly T[]): readonly T[] {
  return isList(value) ? value : [value];
}

function isList<T>(value: T | readonly T[]): value is readonly T[] {
  return Array.isArray(value);
}
