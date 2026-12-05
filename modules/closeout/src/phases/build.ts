import type {
  AttemptRow,
  BuildCloseOut,
  BuildInput,
  CloseOutContext,
  CloseOutProblem,
  Criterion,
  Effect,
  ItemView,
  OpenItem,
  PhaseInputContext,
  RepoName,
  SentBack,
} from '@boxxy/model';
import {
  brandSchemas,
  buildCloseOutSchema,
  definePhase,
  mergeCloseOutSchema,
  storedReviewCloseOutSchema,
  toJSONValue,
  untriagedKind,
  verifyCloseOutSchema,
  verifyInputSchema,
} from '@boxxy/model';
import { match } from 'ts-pattern';
import type { z } from 'zod';
import { buildSchemaParser } from '../build-schema-parser.ts';
import { missingCriteria } from '../missing-criteria.ts';
import { buildCriterionTexts } from '../utils/build-criterion-texts.ts';
import { collectOpenItemProblems } from '../utils/collect-open-item-problems.ts';
import { collectRelationProblems } from '../utils/collect-relation-problems.ts';
import { collectStaleEvidenceProblems } from '../utils/collect-stale-evidence-problems.ts';
import { findLatestCloseOut } from '../utils/find-latest-close-out.ts';
import { findLatestConclusion } from '../utils/find-latest-conclusion.ts';
import { findLatestDesign } from '../utils/find-latest-design.ts';
import { findPullRequestLink } from '../utils/find-pull-request-link.ts';
import { findStoppedReason } from '../utils/find-stopped-reason.ts';

const buildBodySchema = buildCloseOutSchema.omit({ frictionDropped: true });

export const build = definePhase({
  name: brandSchemas.phaseName.parse('build'),
  version: 1,
  worker: brandSchemas.workerKindName.parse('atc.session'),
  outcomes: ['built', 'blocked', 'abandoned'],
  needsAcceptance: true,
  input: (ctx) => toJSONValue(buildBuildInput(ctx)),
  closeOut: buildSchemaParser({
    advertisesOpenItemRepo: true,
    schema: buildBodySchema,
    toBody: (raw: z.output<typeof buildBodySchema>, frictionDropped): BuildCloseOut => ({
      ...raw,
      frictionDropped,
    }),
    check: collectBuildProblems,
  }),

  // A blocked or abandoned build did not reach its goal, so its attempt fails and keeps no
  // session. The failure is the outcome name: the agent's reason is free text, and the engine
  // reads some failure names, such as `usage-limit`. The reason stays in the close-out.
  settle: (input) => ({
    ...match(input.closeOut.result)
      .with({ kind: 'built' }, () => ({ state: 'succeeded' as const, failure: null }))
      .with({ kind: 'blocked' }, { kind: 'abandoned' }, (ended) => ({
        state: 'failed' as const,
        failure: ended.kind,
      }))
      .exhaustive(),
    outcome: input.closeOut.result.kind,
    effects: collectBuildEffects(input.closeOut, input.item, input.repos),
    frictionDropped: input.closeOut.frictionDropped,
  }),
});

function buildBuildInput(ctx: PhaseInputContext): BuildInput {
  return {
    acceptance: buildCriterionTexts(ctx.item),
    design: findLatestDesign(ctx.history),
    conclusion: findLatestConclusion(ctx.history),
    sentBack: findSentBack(ctx.history),
    stopped: findStoppedReason(ctx.history, 'build', buildCloseOutSchema, (body) =>
      body.result.kind === 'blocked' ? body.result.reason : null,
    ),
    pullRequest: findPullRequestLink(ctx.pullRequests),
  };
}

// The latest attempt that sent the build back decides the send-back: a review that asked for
// changes sends its findings, a failed verify its features, and a merge that the owner sent back
// the owner's text. A build after a passed review or a verified verify gets none.
function findSentBack(history: readonly AttemptRow[]): SentBack | null {
  const graded = history.findLast(
    (row) => (row.phase === 'review' || row.phase === 'verify') && row.state === 'succeeded',
  );

  const ownerSentBack = history.findLast(
    (row) => row.phase === 'merge' && row.outcome === 'changes-requested',
  );

  if (
    ownerSentBack !== undefined &&
    history.indexOf(ownerSentBack) > (graded === undefined ? -1 : history.indexOf(graded))
  ) {
    return findOwnerSentBack(ownerSentBack);
  }

  if (graded?.phase === 'verify') {
    return findVerifySentBack(graded);
  }

  const reading = findLatestCloseOut(history, 'review', storedReviewCloseOutSchema)?.reading;

  return reading?.status === 'blocked' && reading.why === 'open-findings'
    ? { from: 'review', head: reading.head, open: reading.open, answerHint: reading.answerHint }
    : null;
}

function findOwnerSentBack(merge: AttemptRow): SentBack | null {
  const closeOut = mergeCloseOutSchema.safeParse(merge.closeOut);
  const sentBack = closeOut.success ? closeOut.data.sentBack : null;

  return sentBack === null
    ? null
    : { from: 'owner', head: sentBack.head, findings: sentBack.findings };
}

function findVerifySentBack(verify: AttemptRow): SentBack | null {
  const closeOut = verifyCloseOutSchema.safeParse(verify.closeOut);
  const input = verifyInputSchema.safeParse(verify.input);

  return closeOut.success && closeOut.data.result.kind === 'failed'
    ? {
        from: 'verify',
        head: input.success ? input.data.head : null,
        features: closeOut.data.result.features,
      }
    : null;
}

function collectBuildProblems(closeOut: BuildCloseOut, ctx: CloseOutContext): CloseOutProblem[] {
  const acceptance = new Set(ctx.item.acceptance.map((criterion) => criterion.id));
  const own = new Set(ctx.evidence.map((row) => row.factId));

  const cited = closeOut.criteria;

  const unknownCriteria = new Set(
    cited.map((entry) => entry.criterion).filter((id) => !acceptance.has(id)),
  );

  const foreignEvidence = new Set(
    cited.map((entry) => entry.evidence).filter((id) => !own.has(id)),
  );

  const missing =
    closeOut.result.kind === 'built' ? missingCriteria(ctx.item, ctx.evidence, cited) : [];

  return [
    ...[...unknownCriteria].map((criterion) => ({ kind: 'unknown-criterion' as const, criterion })),
    ...[...foreignEvidence].map((evidence) => ({ kind: 'foreign-evidence' as const, evidence })),
    ...(missing.length > 0 ? [{ kind: 'built-without-evidence' as const, criteria: missing }] : []),
    ...collectStaleEvidenceProblems(closeOut, ctx),
    ...collectOpenItemProblems(closeOut.openItems, ctx),
    ...collectRelationProblems(closeOut.relations ?? [], [], ctx),
  ];
}

function collectBuildEffects(
  closeOut: BuildCloseOut,
  item: ItemView,
  repos: ReadonlySet<RepoName>,
): Effect[] {
  const acceptance = buildCitedAcceptance(item.acceptance, closeOut.criteria);

  // a failed build keeps the item's acceptance list: the next build of the item cites its evidence
  // again
  const isChanged =
    closeOut.result.kind === 'built' &&
    acceptance.some(
      (criterion, index) => criterion.evidence.length !== item.acceptance[index]?.evidence.length,
    );

  return [
    ...closeOut.openItems.map((openItem) => ({
      kind: 'file-item' as const,
      item: toUntriaged(openItem, item.repo, repos),
    })),
    ...(isChanged ? [{ kind: 'set-acceptance' as const, criteria: acceptance }] : []),
    ...(closeOut.relations ?? []).map((relation) => ({ kind: 'add-relation' as const, relation })),
    ...closeOut.friction.map((friction) => ({ kind: 'record-proposal' as const, friction })),
  ];
}

// Each criterion gains the evidence ids the close-out cites for it, once each.
function buildCitedAcceptance(
  acceptance: readonly Criterion[],
  cited: BuildCloseOut['criteria'],
): Criterion[] {
  return acceptance.map((criterion) => ({
    ...criterion,
    evidence: [
      ...new Set([
        ...criterion.evidence,
        ...cited.filter((entry) => entry.criterion === criterion.id).map((entry) => entry.evidence),
      ]),
    ],
  }));
}

// A build's open item files untriaged, so triage picks its kind and whether it gets a design. The
// kind the builder wrote stays in the body as a hint. A managed repo files under its managed name;
// an unmanaged one files in the item's own repo, named in the body. Repo names ignore case.
function toUntriaged(openItem: OpenItem, own: RepoName, repos: ReadonlySet<RepoName>): OpenItem {
  const { repo, ...rest } = openItem;
  const named = repo === undefined || isSameRepo(repo, own) ? null : repo;
  const managed = named === null ? undefined : [...repos].find((name) => isSameRepo(name, named));
  const unmanaged = named !== null && managed === undefined ? named : null;

  const lines = [
    ...(openItem.body === '' ? [] : [openItem.body]),
    ...(unmanaged === null
      ? []
      : [
          `The build that found this says the fix belongs in \`${unmanaged}\`, which boxxy doesn't manage.`,
        ]),
    ...(openItem.kind === untriagedKind
      ? []
      : [`The build that found this suggested the kind \`${openItem.kind}\`.`]),
  ];

  return {
    ...rest,
    kind: brandSchemas.itemKindName.parse(untriagedKind),
    body: lines.join('\n\n'),
    ...(managed === undefined ? {} : { repo: managed }),
  };
}

function isSameRepo(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}
