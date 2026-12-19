import { z } from 'zod';
import type {
  AnyFlow,
  AnyItemType,
  AnyPool,
  AnyRecipe,
  AnySource,
  AnyStep,
  Deployment,
  Match,
} from '../types.ts';
import { collectNarrowings } from './collect-narrowings.ts';
import type { Narrowing } from './collect-narrowings.ts';
import { resolveBindings } from './resolve-bindings.ts';
import type {
  CheckInput,
  CheckedDeployment,
  Contracts,
  DuplicateOf,
  Fault,
  JsonSchema,
  ReceivesContracts,
  Result,
  StepContracts,
} from './types.ts';

// Checks declarations only: runs no flow, no route and no pool order. It throws what a schema's own
// code, such as a default or a lazy getter, throws while zod writes the schema as JSON Schema.
export function checkDeployment(input: CheckInput): Result<CheckedDeployment, readonly Fault[]> {
  const deployment = input.deployment;
  const plugins = deployment.plugins;

  const itemTypes = collectByName('item-type', [
    ...plugins.map((plugin) => plugin.itemTypes),
    deployment.itemTypes,
  ]);

  const flows = collectByName('flow', [
    ...plugins.map((plugin) => plugin.flows),
    deployment.flows,
    itemTypes.all.flatMap((itemType) => (itemType.flow === undefined ? [] : [itemType.flow])),
  ]);

  const recipes = collectByName('recipe', [
    ...plugins.map((plugin) => plugin.recipes),
    deployment.recipes,
    flows.all.flatMap((flow) => Object.values(flow.recipes)),
  ]);

  const steps = collectSteps(deployment, [
    ...recipes.all.map((recipe) => recipe.step),
    ...flows.all.flatMap((flow) => Object.values(flow.steps)),
  ]);

  const sources = collectByName('source', [
    ...plugins.map((plugin) => plugin.sources),
    deployment.sources,
  ]);

  const settings = collectSettings(deployment);
  const contracts = buildContracts(steps.byName, flows.byName);

  const faults: readonly Fault[] = [
    ...collectByName('plugin', [plugins]).faults,
    ...steps.faults,
    ...itemTypes.faults,
    ...flows.faults,
    ...recipes.faults,
    ...sources.faults,
    ...collectByName('limit', [deployment.limits]).faults,
    ...collectByName('pool', [deployment.pools]).faults,
    ...collectByName(
      'worker',
      plugins.map((plugin) => plugin.workers),
    ).faults,
    ...collectByName(
      'function',
      plugins.map((plugin) => plugin.functions),
    ).faults,
    ...collectByName(
      'process',
      plugins.map((plugin) => plugin.processes),
    ).faults,
    ...collectByName(
      'reporter',
      plugins.map((plugin) => plugin.reporters),
    ).faults,
    ...(input.live === null ? [] : collectLiveNarrowings(input.live, contracts)),
    ...itemTypes.all.flatMap((itemType) => collectReservedFields(itemType)),
    ...recipes.all.flatMap((recipe) => collectUnknownWorkers(recipe, input)),
    ...flows.all.flatMap((flow) => collectReporterFaults(flow, input.reporters)),
    ...itemTypes.all.flatMap((itemType) => collectRouteMismatches(itemType)),
    ...collectByName(
      'event',
      plugins.map((plugin) => plugin.events),
    ).faults,
    ...sources.all.flatMap((source) => collectNeverFires(source, input.events)),
    ...settings.faults,
    ...collectNoPools(flows.all, itemTypes.all, deployment.pools),
  ];

  if (faults.length > 0) {
    return { ok: false, failure: faults };
  }

  return {
    ok: true,
    value: {
      ...resolveBindings({
        steps: steps.byName,
        recipes: recipes.byName,
        flows: flows.byName,
        itemTypes: itemTypes.byName,
      }),
      sources: sources.byName,
      limits: deployment.limits,
      pools: deployment.pools,
      settings: settings.byName,
      contracts,
    },
  };
}

interface Collected<T> {
  readonly byName: ReadonlyMap<string, T>;

  // every distinct declaration, a duplicate's second object too, so its own faults still show
  readonly all: readonly T[];
  readonly faults: readonly Fault[];
}

// The same object listed twice is one declaration; two objects under one name are a duplicate.
function collectByName<T extends { readonly name: string }>(
  of: DuplicateOf,
  lists: readonly (readonly T[] | undefined)[],
): Collected<T> {
  const all = [...new Set(lists.flatMap((list) => list ?? []))];

  const byName = new Map<string, T>();
  const duplicates = new Set<string>();

  for (const declared of all) {
    if (byName.has(declared.name)) {
      duplicates.add(declared.name);
    } else {
      byName.set(declared.name, declared);
    }
  }

  return { byName, all, faults: [...duplicates].map((name) => ({ kind: 'duplicate', of, name })) };
}

// A step a deployment declares under another step's name extends it, and takes its place. A step
// that only a recipe or a flow names joins the plug-ins' steps.
function collectSteps(deployment: Deployment, named: readonly AnyStep[]): Collected<AnyStep> {
  const own = new Set(deployment.steps);

  const listed = collectByName('step', [
    ...deployment.plugins.map((plugin) => plugin.steps),
    named.filter((step) => !own.has(step)),
  ]);

  const byName = new Map(listed.byName);

  const extensions = collectByName('step', [deployment.steps]);
  const narrowed: Fault[] = [];

  for (const step of extensions.byName.values()) {
    const base = byName.get(step.name);

    if (base !== undefined && base !== step) {
      narrowed.push(...collectExtensionNarrowings(base, step));
    }

    byName.set(step.name, step);
  }

  return {
    byName,
    all: [...listed.all, ...extensions.all],
    faults: [...listed.faults, ...extensions.faults, ...narrowed],
  };
}

function collectExtensionNarrowings(base: AnyStep, extended: AnyStep): readonly Fault[] {
  const input = collectNarrowings(
    toJsonSchema(base.input, 'input'),
    toJsonSchema(extended.input, 'input'),
    'grows',
  );

  const outcomes = collectOutcomeNarrowings(
    toJsonSchemas(base.outcomes, 'output'),
    toJsonSchemas(extended.outcomes, 'output'),
  );

  return [
    ...input.map((narrowing) => ({
      kind: 'extension-narrowed' as const,
      step: base.name,
      schema: 'input' as const,
      path: narrowing.path,
    })),
    ...outcomes.map((narrowing) => ({
      kind: 'extension-narrowed' as const,
      step: base.name,
      schema: 'outcomes' as const,
      path: narrowing.path,
    })),
  ];
}

// A start parses its input, so a step's input compares on the input side. A stored outcome or
// message is what its parse returned, and is never parsed again, so those compare on the output
// side. A type zod can't write as JSON Schema, such as a date, becomes a schema with no constraint.
function toJsonSchema(schema: z.ZodType, io: 'input' | 'output'): JsonSchema {
  return z.toJSONSchema(schema, { io, unrepresentable: 'any' });
}

// Each outcome compares as its own schema, so its `$ref`s resolve against its own `$defs`. A
// removed outcome narrows at its name.
function collectOutcomeNarrowings(
  base: Readonly<Record<string, JsonSchema>>,
  extended: Readonly<Record<string, JsonSchema>>,
): readonly Narrowing[] {
  return Object.entries(base).flatMap(([outcome, baseSchema]) => {
    const extendedSchema = Object.hasOwn(extended, outcome) ? extended[outcome] : undefined;

    if (extendedSchema === undefined) {
      return [{ path: outcome, change: 'narrowed' as const }];
    }

    return collectNarrowings(baseSchema, extendedSchema, 'grows').map((narrowing) =>
      toOutcomeNarrowing(outcome, narrowing),
    );
  });
}

function toOutcomeNarrowing(outcome: string, narrowing: Narrowing): Narrowing {
  return {
    path: narrowing.path === '' ? outcome : `${outcome}.${narrowing.path}`,
    change: narrowing.change,
  };
}

function toJsonSchemas(
  schemas: Readonly<Record<string, z.ZodType>>,
  io: 'input' | 'output',
): Readonly<Record<string, JsonSchema>> {
  return Object.fromEntries(
    Object.entries(schemas).map(([name, schema]): [string, JsonSchema] => [
      name,
      toJsonSchema(schema, io),
    ]),
  );
}

interface CollectedSettings {
  readonly byName: ReadonlyMap<string, unknown>;
  readonly faults: readonly Fault[];
}

function collectSettings(deployment: Deployment): CollectedSettings {
  const byName = new Map<string, unknown>();

  const given = deployment.settings ?? {};
  const faults: Fault[] = [];

  for (const plugin of deployment.plugins) {
    if (plugin.settings === undefined) {
      continue;
    }

    const value = Object.hasOwn(given, plugin.name) ? given[plugin.name] : undefined;
    const parsed = parseSettings(plugin.settings, value);

    if (parsed.ok) {
      byName.set(plugin.name, parsed.value);
    } else {
      faults.push({ kind: 'invalid-settings', plugin: plugin.name, issues: parsed.failure });
    }
  }

  return { byName, faults };
}

// A schema that throws while it parses, such as one with an async refinement, refuses the settings
// with the error's message, so the check still returns every fault.
function parseSettings(schema: z.ZodType, value: unknown): Result<unknown, readonly string[]> {
  try {
    const parsed = schema.safeParse(value);

    return parsed.success
      ? { ok: true, value: parsed.data }
      : { ok: false, failure: parsed.error.issues.map((issue) => formatIssue(issue)) };
  } catch (error) {
    // `instanceof` misses an error from the evaluator's own context, which has its own `Error`
    return { ok: false, failure: [Error.isError(error) ? error.message : String(error)] };
  }
}

function formatIssue(issue: z.core.$ZodIssue): string {
  const path = issue.path.map(String).join('.');

  return path === '' ? issue.message : `${path}: ${issue.message}`;
}

function buildContracts(
  steps: ReadonlyMap<string, AnyStep>,
  flows: ReadonlyMap<string, AnyFlow>,
): Contracts {
  const stepContracts = [...steps].map(([name, step]): [string, StepContracts[string]] => [
    name,
    { input: toJsonSchema(step.input, 'input'), outcomes: toJsonSchemas(step.outcomes, 'output') },
  ]);

  // A flow that receives nothing holds an empty entry, so a draft that drops `receives` from a live
  // flow loses each of its messages.
  const receives = [...flows].map(([name, flow]): [string, ReceivesContracts[string]] => [
    name,
    toJsonSchemas(flow.receives ?? {}, 'output'),
  ]);

  return { steps: Object.fromEntries(stepContracts), receives: Object.fromEntries(receives) };
}

// A step or a flow that the draft drops leaves nothing stored to misread, so only those it keeps
// are compared.
function collectLiveNarrowings(live: Contracts, draft: Contracts): readonly Fault[] {
  const outcomes = Object.entries(live.steps).flatMap(([step, liveContract]) => {
    const draftContract = Object.hasOwn(draft.steps, step) ? draft.steps[step] : undefined;

    if (draftContract === undefined) {
      return [];
    }

    return Object.entries(liveContract.outcomes).flatMap(([outcome, liveSchema]) => {
      const draftSchema = Object.hasOwn(draftContract.outcomes, outcome)
        ? draftContract.outcomes[outcome]
        : undefined;

      if (draftSchema === undefined) {
        return [{ kind: 'outcome-narrowed' as const, step, outcome, path: '' }];
      }

      return collectNarrowings(liveSchema, draftSchema, 'grows').map((narrowing) => ({
        kind:
          narrowing.change === 'required'
            ? ('outcome-field-required' as const)
            : ('outcome-narrowed' as const),
        step,
        outcome,
        path: narrowing.path,
      }));
    });
  });

  const receives = Object.entries(live.receives).flatMap(([flow, liveMessages]) => {
    const draftMessages = Object.hasOwn(draft.receives, flow) ? draft.receives[flow] : undefined;

    if (draftMessages === undefined) {
      return [];
    }

    return Object.entries(liveMessages).flatMap(([message, liveSchema]) => {
      const draftSchema = Object.hasOwn(draftMessages, message)
        ? draftMessages[message]
        : undefined;

      if (draftSchema === undefined) {
        return [{ kind: 'receives-narrowed' as const, flow, message, path: '' }];
      }

      return collectNarrowings(liveSchema, draftSchema, 'grows').map((narrowing) => ({
        kind: 'receives-narrowed' as const,
        flow,
        message,
        path: narrowing.path,
      }));
    });
  });

  return [...outcomes, ...receives];
}

const reservedFields = new Set(['step', 'recipe', 'worker', 'type', 'version']);

function collectReservedFields(itemType: AnyItemType): readonly Fault[] {
  return Object.keys(itemType.schema.shape)
    .filter((field) => reservedFields.has(field))
    .map((field) => ({ kind: 'reserved-field', itemType: itemType.name, field }));
}

function collectUnknownWorkers(recipe: AnyRecipe, input: CheckInput): readonly Fault[] {
  const worker = recipe.worker;

  if ('function' in worker && typeof worker.function === 'string') {
    return input.functions.includes(worker.function)
      ? []
      : [{ kind: 'unknown-function', recipe: recipe.name, function: worker.function }];
  }

  if ('process' in worker && typeof worker.process === 'string') {
    return input.processes.includes(worker.process)
      ? []
      : [{ kind: 'unknown-process', recipe: recipe.name, process: worker.process }];
  }

  return input.workers.includes(worker.name)
    ? []
    : [{ kind: 'unknown-worker', recipe: recipe.name, worker: worker.name }];
}

function collectReporterFaults(flow: AnyFlow, hosted: readonly string[]): readonly Fault[] {
  const reporters = flow.reporters ?? {};

  const unbound = Object.keys(flow.reports ?? {})
    .filter((report) => !Object.hasOwn(reporters, report))
    .map((report) => ({ kind: 'report-unbound' as const, flow: flow.name, report }));

  const bindings = [
    ...Object.values(reporters),
    ...Object.values(flow.facts ?? {}).flatMap((list) => list ?? []),
  ];

  const unknown = [...new Set(bindings.map((binding) => binding.via.name))]
    .filter((reporter) => !hosted.includes(reporter))
    .map((reporter) => ({ kind: 'unknown-reporter' as const, flow: flow.name, reporter }));

  return [...unbound, ...unknown];
}

// The item's fields as its schema gives them, against what the flow's input parses. A route runs
// no code here, so only a constant `flow` is compared.
function collectRouteMismatches(itemType: AnyItemType): readonly Fault[] {
  const flow = itemType.flow;

  if (flow === undefined) {
    return [];
  }

  const fields = toJsonSchema(itemType.schema, 'output');

  return collectNarrowings(fields, toJsonSchema(flow.input, 'input'), 'accepts').map(
    (narrowing) => ({
      kind: 'route-mismatch',
      itemType: itemType.name,
      flow: flow.name,
      path: narrowing.path,
    }),
  );
}

// A schedule has no runner yet, and an event that no hosted plug-in feeds never arrives.
function collectNeverFires(source: AnySource, fed: readonly string[]): readonly Fault[] {
  if (source.on.kind === 'schedule') {
    return [{ kind: 'source-never-fires', source: source.name, event: null }];
  }

  return fed.includes(source.on.name)
    ? []
    : [{ kind: 'source-never-fires', source: source.name, event: source.on.name }];
}

// A pool's `version` and `item` matches never disqualify it. The check runs no route, so a flow that
// no constant `flow` reaches needs a pool for one item type with a route, or for any item type when
// none has one.
function collectNoPools(
  flows: readonly AnyFlow[],
  itemTypes: readonly AnyItemType[],
  pools: readonly AnyPool[],
): readonly Fault[] {
  const routed = itemTypes
    .filter((itemType) => itemType.route !== undefined)
    .map((itemType) => itemType.name);

  return flows.flatMap((flow) => {
    const constant = itemTypes
      .filter((itemType) => itemType.flow === flow)
      .map((itemType) => itemType.name);

    return Object.entries(flow.steps).flatMap(([handle, step]) => {
      const recipe = Object.hasOwn(flow.recipes, handle) ? flow.recipes[handle] : undefined;

      if (recipe === undefined) {
        return [];
      }

      const run = { step: step.name, recipe: recipe.name, worker: recipe.worker.name };

      const isPooled = (type: string | null) =>
        pools.some((pool) => isTaken(pool.takes, run, type));

      const taken =
        constant.length > 0
          ? constant.every((type) => isPooled(type))
          : (routed.length === 0 ? [null] : routed).some((type) => isPooled(type));

      return taken ? [] : [{ kind: 'no-pool' as const, flow: flow.name, handle }];
    });
  });
}

interface Handle {
  readonly step: string;
  readonly recipe: string;
  readonly worker: string;
}

function isTaken(takes: Match, run: Handle, type: string | null): boolean {
  return (
    hasName(takes.step, run.step) &&
    hasName(takes.recipe, run.recipe) &&
    hasName(takes.worker, run.worker) &&
    (type === null || hasName(takes.type, type))
  );
}

interface Named {
  readonly name: string;
}

function hasName(match: Named | readonly Named[] | undefined, name: string): boolean {
  if (match === undefined) {
    return true;
  }

  return (isList(match) ? match : [match]).some((entry) => entry.name === name);
}

function isList(match: Named | readonly Named[]): match is readonly Named[] {
  return Array.isArray(match);
}
