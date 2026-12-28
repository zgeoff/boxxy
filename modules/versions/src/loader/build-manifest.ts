import type { DeploymentManifest, ManifestMatch } from '@boxxy/engine';
import type { CheckedDeployment, Match } from '@boxxy/kit';
import { z } from 'zod';
import { buildFieldsSchema } from './build-fields-schema.ts';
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
      canContinue: recipe.worker.can?.continue === true,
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
    sources: [...checked.sources.values()].flatMap((source) =>
      source.on.kind === 'event' ? [{ name: source.name, event: source.on.name }] : [],
    ),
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
    messageInputSchemas: Object.fromEntries(
      flows.map((flow) => [
        flow.name,
        Object.fromEntries(
          Object.entries(flow.receives ?? {}).map(([message, schema]) => [
            message,
            z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }),
          ]),
        ),
      ]),
    ),
  };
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
