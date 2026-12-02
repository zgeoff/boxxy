import type {
  AcceptanceInput,
  CloseOutContext,
  CloseOutProblem,
  DesignMode,
  Effect,
  Pipeline,
  PipelineStep,
  TriageCloseOut,
} from '@boxxy/model';
import {
  brandSchemas,
  definePhase,
  getDesignMode,
  toJSONValue,
  triageCloseOutSchema,
} from '@boxxy/model';
import { P, match } from 'ts-pattern';
import type { z } from 'zod';
import { buildSchemaParser } from '../build-schema-parser.ts';
import { buildCriteria } from '../utils/build-criteria.ts';
import { buildCriterionTexts } from '../utils/build-criterion-texts.ts';
import { collectCriterionTagProblems } from '../utils/collect-criterion-tag-problems.ts';
import { collectOpenItemProblems } from '../utils/collect-open-item-problems.ts';
import { collectRelationProblems } from '../utils/collect-relation-problems.ts';
import { findStoppedReason } from '../utils/find-stopped-reason.ts';
import { design } from './design.ts';

const triageBodySchema = triageCloseOutSchema.omit({ frictionDropped: true });
const triagePhase = brandSchemas.phaseName.parse('triage');

export const triage = definePhase({
  name: triagePhase,
  version: 1,
  worker: brandSchemas.workerKindName.parse('atc.session'),
  outcomes: ['accepted', 'duplicate', 'declined', 'needs-owner', 'split'],
  needsAcceptance: false,
  input: (ctx) =>
    toJSONValue({
      acceptance: buildCriterionTexts(ctx.item),
      stopped: findStoppedReason(ctx.history, 'triage', triageCloseOutSchema, (body) =>
        body.result.kind === 'needs-owner' ? body.result.question : null,
      ),
    } satisfies AcceptanceInput),
  closeOut: buildSchemaParser({
    schema: triageBodySchema,
    toBody: (raw: z.output<typeof triageBodySchema>, frictionDropped): TriageCloseOut => ({
      ...raw,
      frictionDropped,
    }),
    check: collectTriageProblems,
  }),
  settle: (input) => ({
    state: 'succeeded',
    failure: null,
    outcome: input.closeOut.result.kind,
    effects: collectTriageEffects(input.closeOut),
    frictionDropped: input.closeOut.frictionDropped,
  }),
});

// The owner routes an item to an attended design, and triage may raise the mode but never lower it.
const designModeDowngradeMessage =
  'the owner set this item to an attended design, and triage may not change it to `agent`: leave `designMode` out of `set`, and when you think the item needs no design with the owner, say why in Context';

function collectTriageProblems(closeOut: TriageCloseOut, ctx: CloseOutContext): CloseOutProblem[] {
  const acceptance = closeOut.set?.acceptance ?? ctx.item.acceptance;
  const kind = closeOut.set?.kind;
  const ownerMode = getDesignMode(ctx.item.fields);
  const designMode = ownerMode === 'attended' ? ownerMode : (closeOut.set?.designMode ?? ownerMode);
  const pipeline = ctx.world.pipelines.get(kind ?? ctx.item.kind);
  const duplicateOf = closeOut.result.kind === 'duplicate' ? [closeOut.result.of] : [];
  const parts = closeOut.result.kind === 'split' ? closeOut.result.openItems : [];

  const implied = duplicateOf.map((target) => ({
    type: brandSchemas.relationTypeName.parse('duplicate-of'),
    target,
  }));

  return [
    ...(closeOut.result.kind === 'accepted' &&
    acceptance.length === 0 &&
    !isDesignNext(pipeline, designMode)
      ? [{ kind: 'no-acceptance' as const }]
      : []),
    ...(kind !== undefined && !ctx.world.kinds.has(kind)
      ? [{ kind: 'unknown-kind' as const, itemKind: kind }]
      : []),
    ...(getDesignMode(ctx.item.fields) === 'attended' && closeOut.set?.designMode === 'agent'
      ? [{ kind: 'phase-rule' as const, message: designModeDowngradeMessage }]
      : []),
    ...collectCriterionTagProblems(closeOut.set?.acceptance ?? [], ctx),
    ...collectOpenItemProblems(parts, ctx),
    ...duplicateOf
      .filter((item) => item === ctx.item.id)
      .map(() => ({
        kind: 'phase-rule' as const,
        message: 'an item is not a duplicate of itself',
      })),
    ...collectRelationProblems(closeOut.relations, implied, ctx),
  ];
}

// The design writes the acceptance list, so an accepted item may go to it with none. A gate that
// could skip the design would send the item on to a step that needs the list.
function isDesignNext(pipeline: Pipeline | undefined, designMode: DesignMode): boolean {
  const step = pipeline === undefined ? null : findAcceptedStep(pipeline);

  if (step?.phase !== design.name) {
    return false;
  }

  return (
    step.criteria === undefined &&
    (step.waits ?? []).length === 0 &&
    (step.skipWhen ?? []).every(
      (condition) => 'designMode' in condition && condition.designMode !== designMode,
    )
  );
}

// An accepted triage moves the item along the triage step's `accepted` edge when the kind's
// pipeline has a triage step, and to the pipeline's first step when it has none.
function findAcceptedStep(pipeline: Pipeline): PipelineStep | null {
  const index = pipeline.steps.findIndex((step) => step.phase === triagePhase);

  if (index === -1) {
    return pipeline.steps[0] ?? null;
  }

  const edge = pipeline.steps[index]?.on['accepted'];

  return match(edge)
    .returnType<PipelineStep | null>()
    .with('next', () => pipeline.steps[index + 1] ?? null)
    .with({ to: P.string }, (jump) => pipeline.steps.find((step) => step.phase === jump.to) ?? null)
    .otherwise(() => null);
}

function collectTriageEffects(closeOut: TriageCloseOut): Effect[] {
  const set = closeOut.set ?? {};

  return [
    ...(set.kind === undefined ? [] : [{ kind: 'set-kind' as const, itemKind: set.kind }]),
    ...(set.designMode === undefined
      ? []
      : [{ kind: 'set-field' as const, field: 'designMode' as const, value: set.designMode }]),
    ...(set.acceptance === undefined
      ? []
      : [{ kind: 'set-acceptance' as const, criteria: buildCriteria(set.acceptance) }]),
    ...(set.body === undefined ? [] : [{ kind: 'set-body' as const, body: set.body }]),
    ...closeOut.relations.map((relation) => ({ kind: 'add-relation' as const, relation })),
    ...buildResultEffects(closeOut.result),
    ...closeOut.friction.map((friction) => ({ kind: 'record-proposal' as const, friction })),
  ];
}

// A duplicate closes with `of`, which adds the `duplicate-of` relation in the same change. A split
// files its parts and closes the item; a hold edge withholds the close, and the parts still file.
function buildResultEffects(result: TriageCloseOut['result']): Effect[] {
  return match(result)
    .returnType<Effect[]>()
    .with({ kind: 'accepted' }, { kind: 'needs-owner' }, () => [])
    .with({ kind: 'split' }, (split) => [
      ...split.openItems.map((openItem) => ({ kind: 'file-item' as const, item: openItem })),
      { kind: 'close-item' as const, reason: 'split', of: null },
    ])
    .with({ kind: 'duplicate' }, (duplicate) => [
      { kind: 'close-item', reason: 'duplicate', of: duplicate.of },
    ])
    .with({ kind: 'declined' }, (declined) => [
      { kind: 'close-item', reason: declined.reason, of: null },
    ])
    .exhaustive();
}
