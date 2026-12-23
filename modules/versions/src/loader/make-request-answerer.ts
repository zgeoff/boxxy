import type {
  EvaluateRequest,
  EvaluatorLoad,
  EvaluatorReply,
  EvaluatorRequest,
  FireRequest,
  FlowFault,
  ItemEvaluation,
  ParseRequest,
  Result,
  RouteRequest,
  Routed,
} from '@boxxy/engine';
import {
  collectDroppedFieldIssues,
  collectPlaces,
  evaluate,
  fire,
  resolveItemFields,
  route,
} from '@boxxy/engine';
import type { CheckedDeployment, Contracts, Filing } from '@boxxy/kit';
import { checkDeployment } from '@boxxy/kit';
import { P, match } from 'ts-pattern';
import type { z } from 'zod';
import { buildManifest } from './build-manifest.ts';
import { collectDeploymentFiles } from './collect-deployment-files.ts';
import { isDeployment } from './is-deployment.ts';
import type { DeploymentLoad } from './make-deployment-loader.ts';
import { makeDeploymentLoader } from './make-deployment-loader.ts';

export interface AnswererDependencies {
  readonly load: EvaluatorLoad;

  // runs every microtask the flow queues, as the engine's `evaluate` asks
  readonly drain: () => Promise<void>;
}

// What the evaluator runs for each request. Each request loads the bundle into a fresh context and
// checks it again, so the flows it evaluates hold no state from an earlier request.
export function makeRequestAnswerer(
  dependencies: AnswererDependencies,
): (request: EvaluatorRequest) => Promise<EvaluatorReply> {
  const loadDeployment = makeDeploymentLoader(dependencies.load.bundle);

  return async (request) => {
    const live = request.kind === 'check' ? request.live : null;

    const checked = await readChecked(loadDeployment, live, dependencies.load);

    if (!checked.ok) {
      return checked.failure;
    }

    return match(request)
      .returnType<Promise<EvaluatorReply>>()
      .with({ kind: 'check' }, () =>
        Promise.resolve({
          kind: 'checked',
          manifest: buildManifest(checked.value),
          deploymentFiles: collectDeploymentFiles(checked.value.recipes.values()),
        }),
      )
      .with({ kind: 'evaluate' }, async (evaluated) => {
        const evaluation = await runEvaluation(
          checked.value,
          evaluated.request,
          dependencies.drain,
        );

        return { kind: 'evaluated', evaluation };
      })
      .with({ kind: 'parse' }, async (parsed) => {
        const result = await readParsed(checked.value, parsed.request);

        return { kind: 'parsed', result };
      })
      .with({ kind: 'route' }, (routed) =>
        Promise.resolve({ kind: 'routed', result: pickRoute(checked.value, routed.request) }),
      )
      .with({ kind: 'order' }, (ordered) =>
        Promise.resolve({
          kind: 'ordered',
          result: collectPlaces(checked.value.pools, ordered.request.runs),
        }),
      )
      .with({ kind: 'fire' }, (fired) =>
        Promise.resolve({ kind: 'fired', result: pickFiling(checked.value, fired.request) }),
      )
      .exhaustive();
  };
}

async function readChecked(
  loadDeployment: DeploymentLoad,
  live: Contracts | null,
  load: EvaluatorLoad,
): Promise<Result<CheckedDeployment, EvaluatorReply>> {
  const loaded = await loadDeployment();

  if (!loaded.ok) {
    return { ok: false, failure: { kind: 'load-failed', message: loaded.failure } };
  }

  if (!isDeployment(loaded.value)) {
    return {
      ok: false,
      failure: { kind: 'load-failed', message: 'the default export is not a deployment' },
    };
  }

  try {
    const checked = checkDeployment({ deployment: loaded.value, live, ...load.installed });

    return checked.ok
      ? checked
      : { ok: false, failure: { kind: 'refused', faults: checked.failure } };
  } catch (error) {
    return { ok: false, failure: { kind: 'load-failed', message: describeError(error) } };
  }
}

function describeError(error: unknown): string {
  return Error.isError(error) ? error.message : String(error);
}

async function runEvaluation(
  checked: CheckedDeployment,
  request: EvaluateRequest,
  drain: () => Promise<void>,
): Promise<ItemEvaluation> {
  const flow = checked.flows.get(request.flow);
  const itemType = checked.itemTypes.get(request.item.type);

  if (flow === undefined || itemType === undefined) {
    const message =
      flow === undefined
        ? `the version has no flow ${request.flow}`
        : `the version has no item type ${request.item.type}`;

    return {
      intents: [],
      verdict: { kind: 'hold', reason: 'flow fault', key: null },
      reads: [],
      awaits: [],
      faults: [{ kind: 'threw', message }],
      itemFields: null,
    };
  }

  const evaluation = await evaluate({
    flow,
    itemType,
    item: request.item,
    history: request.history,
    going: request.going,
    returned: request.returned,
    drain,
  });

  const isRunWanted = evaluation.intents.some(
    (intent) => intent.kind === 'start' && intent.state === 'wanted',
  );

  return {
    ...evaluation,
    itemFields: isRunWanted ? await resolveItemFields(itemType, request.item) : null,
  };
}

async function readParsed(
  checked: CheckedDeployment,
  request: ParseRequest,
): Promise<Result<unknown, readonly string[]>> {
  const schema = pickSchema(checked, request);

  if (typeof schema === 'string') {
    return { ok: false, failure: [schema] };
  }

  const droppedFieldIssues = collectRequestDroppedFieldIssues(checked, request);

  if (droppedFieldIssues.length > 0) {
    return { ok: false, failure: droppedFieldIssues };
  }

  try {
    const parsed = await schema.safeParseAsync(request.value);

    if (parsed.success) {
      return { ok: true, value: parsed.data };
    }

    return {
      ok: false,
      failure: parsed.error.issues.map(
        (issue) => `${['value', ...issue.path.map(String)].join('.')}: ${issue.message}`,
      ),
    };
  } catch (error) {
    return { ok: false, failure: [describeError(error)] };
  }
}

// the schema, or why the version has none
function pickSchema(checked: CheckedDeployment, request: ParseRequest): z.ZodType | string {
  return match(request)
    .returnType<z.ZodType | string>()
    .with(
      { kind: 'settings' },
      (settings) =>
        checked.recipes.get(settings.recipe)?.worker.settings ??
        `the version has no recipe ${settings.recipe}`,
    )
    .with(
      { kind: 'outcome' },
      (outcome) =>
        checked.steps.get(outcome.step)?.outcomes[outcome.outcome] ??
        `the version has no outcome ${outcome.outcome} of step ${outcome.step}`,
    )
    .with(
      { kind: 'fields' },
      (fields) =>
        checked.itemTypes.get(fields.itemType)?.schema ??
        `the version has no item type ${fields.itemType}`,
    )
    .with(
      { kind: 'message' },
      (message) =>
        checked.flows.get(message.flow)?.receives?.[message.message] ??
        `the version has no message ${message.message} for flow ${message.flow}`,
    )
    .exhaustive();
}

// the issues for each top-level key of new fields that the item type's schema would drop
function collectRequestDroppedFieldIssues(
  checked: CheckedDeployment,
  request: ParseRequest,
): string[] {
  return match(request)
    .returnType<string[]>()
    .with({ kind: 'fields' }, (fields) => {
      const itemType = checked.itemTypes.get(fields.itemType);

      return itemType === undefined ? [] : collectDroppedFieldIssues(itemType.schema, fields.value);
    })
    .with({ kind: P.union('settings', 'outcome', 'message') }, () => [])
    .exhaustive();
}

function pickRoute(checked: CheckedDeployment, request: RouteRequest): Result<Routed, FlowFault> {
  const itemType = checked.itemTypes.get(request.item.type);

  if (itemType === undefined) {
    return {
      ok: false,
      failure: { kind: 'threw', message: `the version has no item type ${request.item.type}` },
    };
  }

  return route({
    itemType,
    item: request.item,
    refuseUnknownFields: request.refuseUnknownFields,
  });
}

function pickFiling(
  checked: CheckedDeployment,
  request: FireRequest,
): Result<readonly Filing[], FlowFault> {
  const source = checked.sources.get(request.source);

  if (source === undefined) {
    return {
      ok: false,
      failure: { kind: 'threw', message: `the version has no source ${request.source}` },
    };
  }

  return fire({ source, at: request.at, payload: request.payload, live: request.live });
}
