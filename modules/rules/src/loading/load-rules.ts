import type { TreeFile } from '@boxxy/content-hash';
import { contentHash, hashBytes, hashTree } from '@boxxy/content-hash';
import type {
  Concept,
  ConceptName,
  ConceptPin,
  ItemKindName,
  KindRules,
  Limit,
  LoadRejection,
  LoadResult,
  PhaseKind,
  PhaseName,
  Pipeline,
  PipelineStep,
  Pool,
  RecipeMaterial,
  RecipeName,
  RelationType,
  RelationTypeName,
  RepoName,
  RepoPolicy,
  RulesVersion,
  SkipCondition,
  SpawnScope,
  WaitKind,
  WorkerKindName,
} from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import { findPromptTemplateFault } from '@boxxy/prompt-template';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { rulesFileName } from '../constants.ts';
import { parseConceptEntry } from '../parse/parse-concept-entry.ts';
import { parseRulesFile } from '../parse/parse-rules-file.ts';
import type { ParsedRulesFile, ParsedStep } from '../parse/rules-file-schema.ts';
import { buildRegistry } from '../registry/build-registry.ts';
import { resolvePlugin } from '../registry/resolve-plugin.ts';
import { resolveSignalRef } from '../registry/resolve-signal-ref.ts';
import type { Checked, PinnedConcept, ResolvedSignal } from '../types.ts';
import { buildRejection } from './build-rejection.ts';
import { collectFilterRejections } from './collect-filter-rejections.ts';
import { collectGateRejections } from './collect-gate-rejections.ts';
import { collectMergeRejections } from './collect-merge-rejections.ts';
import { collectRecipeRejections } from './collect-recipe-rejections.ts';
import { collectScopeRejections } from './collect-scope-rejections.ts';
import { collectShipWarnings } from './collect-ship-warnings.ts';
import { collectStepRejections } from './collect-step-rejections.ts';
import { collectWaitRejections } from './collect-wait-rejections.ts';
import { toFilter } from './to-filter.ts';

interface LoadRulesInput {
  readonly checkout: {
    readonly commit: string;
    readonly files: ReadonlyMap<string, Uint8Array>;
  };
  readonly concepts: readonly Concept[];
  readonly pins: ReadonlyMap<ConceptName, ConceptPin>;

  // the phase kinds the server registers, as it registers the concepts
  readonly phases: readonly PhaseKind[];

  // the names of the workers the server built
  readonly workers: readonly WorkerKindName[];

  // where each credentialed atc agent may run; with none, any recipe may name any agent
  readonly spawn?: SpawnScope;

  // the wait kinds the server registers; with none, no step may wait
  readonly waits?: readonly WaitKind[];
}

export function loadRules(input: LoadRulesInput): LoadResult {
  const rulesBytes = input.checkout.files.get(rulesFileName);

  if (rulesBytes === undefined) {
    return {
      kind: 'rejected',
      rejections: [
        buildRejection([], { kind: 'invalid', message: `the checkout has no ${rulesFileName}` }),
      ],
    };
  }

  return match(parseRulesFile(rulesFileName, rulesBytes))
    .with({ kind: 'rejected' }, (rejected): LoadResult => rejected)
    .with({ kind: 'parsed' }, (parsed) => buildLoadResult(parsed.file, rulesBytes, input))
    .exhaustive();
}

const noSpawn: SpawnScope = { agents: {}, phases: {}, repos: [] };

function buildLoadResult(
  file: ParsedRulesFile,
  rulesBytes: Uint8Array,
  input: LoadRulesInput,
): LoadResult {
  const pinned = collectPinnedConcepts(file, input.concepts);

  const built = buildRegistry(
    pinned.value,
    pinned.value.map((entry) => getPin(input.pins, entry.concept)),
  );

  const registry = built.value;
  const phases = buildPhases(input.phases);
  const waits = buildWaits(input.waits ?? []);
  const lead = file.lead.map((ref, index) => resolveSignalRef(ref, ['lead', index], registry));

  const pools = file.pools.map((pool, poolIndex) => ({
    pool,
    order: pool.order.map((ref, index) =>
      resolveSignalRef(ref, ['pools', poolIndex, 'order', index], registry),
    ),
  }));

  const propagation = file.propagation.map((line, index) =>
    resolveSignalRef(line.value, ['propagation', index, 'value'], registry),
  );

  const gates = pinned.value.flatMap((entry) =>
    (entry.concept.gates ?? []).map((gate) =>
      resolvePlugin(gate, {}, gate.name, ['concepts', entry.entryIndex]),
    ),
  );

  const prompts = collectPrompts(file, input.checkout.files);
  const signals = [...lead, ...pools.flatMap((pool) => pool.order), ...propagation];

  const rejections = [
    ...pinned.rejections,
    ...built.rejections,
    ...[...signals, ...gates].flatMap((checked) => checked.rejections),
    ...collectPropagationRejections(file, propagation),
    ...collectStepRejections(file, phases, input.workers),
    ...collectGateRejections(file),
    ...collectWaitRejections(file, { waits, phases, workers: input.workers }),
    ...collectMergeRejections(file),
    ...collectRecipeRejections(file),
    ...collectScopeRejections(file, input.spawn ?? noSpawn),
    ...collectFilterRejections(file, registry),
    ...collectSleepRejections(file),
    ...collectRecoveryRejections(file),
    ...prompts.rejections,
  ];

  if (rejections.length > 0) {
    return { kind: 'rejected', rejections };
  }

  const version = buildRulesVersion({
    commit: input.checkout.commit,
    files: [
      { path: rulesFileName, bytes: rulesBytes, executable: false },
      ...prompts.value.flatMap((prompt) => [
        { path: prompt.recipe.prompt, bytes: prompt.bytes, executable: false },
        ...(prompt.rework === null ? [] : [{ ...prompt.rework, executable: false }]),
      ]),
    ],
    pins: registry.pins,
    phases: input.phases,
  });

  const leadKeys = lead.map((checked) => getValue(checked).key);

  return {
    kind: 'loaded',
    rules: {
      version,
      commit: input.checkout.commit,
      registry,
      signals: new Map(
        signals.map((checked) => [getValue(checked).key, getValue(checked).resolved]),
      ),
      gates: gates.map((checked) => getValue(checked)),
      kinds: buildKinds(file),
      phases,
      waits,
      repos: buildRepos(file),
      limits: file.limits.map((limit): Limit => ({
        name: limit.name,
        max: limit.max,
        counts: toFilter(limit.counts),
      })),
      pools: pools.map((entry): Pool => ({
        name: entry.pool.name,
        takes: toFilter(entry.pool.takes),
        order: [...new Set([...leadKeys, ...entry.order.map((checked) => getValue(checked).key)])],
      })),
      propagation: file.propagation,
      recipes: new Map(
        prompts.value.map((prompt): [RecipeName, RecipeMaterial] => [
          prompt.name,
          {
            name: prompt.name,
            recipe: prompt.recipe,
            promptHash: hashBytes(prompt.bytes),
            ...(prompt.rework === null ? {} : { reworkPromptHash: hashBytes(prompt.rework.bytes) }),
            rulesVersion: version,
          },
        ]),
      ),
      sleep: file.sleep,
      recovery: file.recovery,
      criterionTags: file.criterionTags,
      skills: file.skills ?? null,
      merge: file.merge ?? null,
      relationTypes: new Map(
        file.relationTypes.map((name): [RelationTypeName, RelationType] => [name, { name }]),
      ),
    },
    warnings: collectShipWarnings(file, (input.spawn ?? noSpawn).repos),
  };
}

function collectPinnedConcepts(
  file: ParsedRulesFile,
  concepts: readonly Concept[],
): { readonly value: readonly PinnedConcept[]; readonly rejections: readonly LoadRejection[] } {
  const pinned: PinnedConcept[] = [];
  const rejections: LoadRejection[] = [];

  for (const [entryIndex, entry] of file.concepts.entries()) {
    const ref = parseConceptEntry(entry);

    const concept = concepts.find(
      (candidate) => candidate.name === ref.name && candidate.version === ref.version,
    );

    if (concept === undefined) {
      rejections.push(
        buildRejection(['concepts', entryIndex], { kind: 'unknown-concept', ref: entry }),
      );
    } else {
      pinned.push({ concept, entryIndex });
    }
  }

  return { value: pinned, rejections };
}

function getPin(pins: ReadonlyMap<ConceptName, ConceptPin>, concept: Concept): ConceptPin {
  const ref = `${concept.name}@${concept.version}` as const;
  const pin = pins.get(concept.name);

  invariant(pin?.ref === ref, `the server passes a pin for each concept, and has none for ${ref}`);

  return pin;
}

function buildPhases(phases: readonly PhaseKind[]): ReadonlyMap<PhaseName, PhaseKind> {
  const byName = new Map(phases.map((phase) => [phase.name, phase]));

  invariant(byName.size === phases.length, 'the server registers each phase kind once');

  return byName;
}

function buildWaits(waits: readonly WaitKind[]): ReadonlyMap<string, WaitKind> {
  const byName = new Map(waits.map((wait) => [wait.name, wait]));

  invariant(byName.size === waits.length, 'the server registers each wait kind once');

  return byName;
}

interface RecipePrompt {
  readonly name: RecipeName;
  readonly recipe: ParsedRulesFile['recipes'][RecipeName];
  readonly bytes: Uint8Array;

  // the recipe's `reworkPrompt`; null when it has none
  readonly rework: { readonly path: string; readonly bytes: Uint8Array } | null;
}

function collectPrompts(
  file: ParsedRulesFile,
  files: ReadonlyMap<string, Uint8Array>,
): { readonly value: readonly RecipePrompt[]; readonly rejections: readonly LoadRejection[] } {
  const prompts: RecipePrompt[] = [];
  const rejections: LoadRejection[] = [];

  for (const [name, recipe] of Object.entries(file.recipes)) {
    const first = checkPromptFile(files, recipe.prompt, ['recipes', name, 'prompt']);

    const rework =
      recipe.reworkPrompt === undefined
        ? null
        : {
            path: recipe.reworkPrompt,
            checked: checkPromptFile(files, recipe.reworkPrompt, ['recipes', name, 'reworkPrompt']),
          };

    rejections.push(...first.rejections, ...(rework?.checked.rejections ?? []));

    if (first.value === null || rework?.checked.value === null) {
      continue;
    }

    prompts.push({
      name: brandSchemas.recipeName.parse(name),
      recipe,
      bytes: first.value,
      rework: rework === null ? null : { path: rework.path, bytes: rework.checked.value },
    });
  }

  return { value: prompts, rejections };
}

function checkPromptFile(
  files: ReadonlyMap<string, Uint8Array>,
  path: string,
  at: readonly (string | number)[],
): Checked<Uint8Array> {
  const bytes = files.get(path);

  if (bytes === undefined) {
    return { value: null, rejections: [buildRejection(at, { kind: 'missing-prompt', path })] };
  }

  const fault = findPromptTemplateFault(new TextDecoder().decode(bytes));

  return fault === null
    ? { value: bytes, rejections: [] }
    : {
        value: null,
        rejections: [buildRejection(at, { kind: 'bad-prompt', path, message: fault })],
      };
}

function collectPropagationRejections(
  file: ParsedRulesFile,
  signals: readonly Checked<ResolvedSignal>[],
): LoadRejection[] {
  const relationTypes: ReadonlySet<string> = new Set(file.relationTypes);

  return file.propagation.flatMap((line, index) => {
    const rejections: LoadRejection[] = [];
    const signal = signals[index]?.value ?? null;

    if (!relationTypes.has(line.over)) {
      rejections.push(
        buildRejection(['propagation', index, 'over'], {
          kind: 'unknown-relation-type',
          relation: line.over,
        }),
      );
    }

    if (signal !== null && !signal.resolved.open((plugin) => plugin.combine !== undefined)) {
      rejections.push(
        buildRejection(['propagation', index, 'value'], {
          kind: 'signal-without-combine',
          signal: line.value,
        }),
      );
    }

    return rejections;
  });
}

function collectSleepRejections(file: ParsedRulesFile): LoadRejection[] {
  const sleep = file.sleep;

  return [
    ...(sleep.afterQuietMinutes < sleep.afterIdleMinutes
      ? [buildRejection(['sleep', 'afterQuietMinutes'], { kind: 'quiet-below-idle' })]
      : []),
    ...(sleep.afterUnattendedMinutes < sleep.afterQuietMinutes
      ? [buildRejection(['sleep', 'afterUnattendedMinutes'], { kind: 'unattended-below-quiet' })]
      : []),
  ];
}

function collectRecoveryRejections(file: ParsedRulesFile): LoadRejection[] {
  const recovery = file.recovery;

  return [
    ...(recovery.resume.firstWaitSeconds > recovery.resume.maxWaitSeconds
      ? [
          buildRejection(['recovery', 'resume', 'firstWaitSeconds'], {
            kind: 'first-wait-above-max',
          }),
        ]
      : []),
    ...(recovery.hostUnavailable.firstWaitSeconds > recovery.hostUnavailable.maxWaitSeconds
      ? [
          buildRejection(['recovery', 'hostUnavailable', 'firstWaitSeconds'], {
            kind: 'first-wait-above-max',
          }),
        ]
      : []),
  ];
}

interface RulesVersionInput {
  readonly commit: string;
  readonly files: readonly TreeFile[];
  readonly pins: readonly ConceptPin[];
  readonly phases: readonly PhaseKind[];
}

// A replay needs the exact plug-in code, so each concept pin and each phase kind's version are
// part of the version.
function buildRulesVersion(input: RulesVersionInput): RulesVersion {
  return brandSchemas.rulesVersion.parse(
    contentHash({
      commit: input.commit,
      files: hashTree(input.files),
      pins: input.pins.map((pin) => ({ ref: pin.ref, sourceHash: pin.sourceHash })),
      phases: input.phases.map((phase) => `${phase.name}@${phase.version}`).toSorted(),
    }),
  );
}

function getValue<T>(checked: Checked<T>): T {
  invariant(checked.value !== null, 'the loader builds rules only when every check passed');

  return checked.value;
}

function buildKinds(file: ParsedRulesFile): ReadonlyMap<ItemKindName, KindRules> {
  const pipelines = new Map(
    Object.entries(file.pipelines).map(([name, steps]): [string, Pipeline] => [
      name,
      { name: brandSchemas.pipelineName.parse(name), steps: steps.map((step) => buildStep(step)) },
    ]),
  );

  return new Map(
    Object.entries(file.kinds).map(([name, kind]): [ItemKindName, KindRules] => {
      const pipeline = pipelines.get(kind.pipeline);

      invariant(
        pipeline,
        `the rules file schema refuses the kind ${name}, whose pipeline is missing`,
      );

      return [brandSchemas.itemKindName.parse(name), { pipeline, recipes: kind.recipes }];
    }),
  );
}

function buildStep(step: ParsedStep): PipelineStep {
  invariant(step.timeoutMinutes !== undefined, 'the loader refuses a step with no time limit');

  return {
    phase: step.phase,
    maxAttempts: step.maxAttempts,
    timeoutMinutes: step.timeoutMinutes,
    on: step.on,
    ...(step.criteria === undefined ? {} : { criteria: step.criteria }),
    ...(step.skipWhen === undefined ? {} : { skipWhen: step.skipWhen.map(toSkipCondition) }),
    ...(step.waits === undefined ? {} : { waits: step.waits }),
    ...(step.waitNoticeHours === undefined ? {} : { waitNoticeHours: step.waitNoticeHours }),
    ...(step.skip === undefined ? {} : { skip: step.skip }),
  };
}

function toSkipCondition(condition: Readonly<Record<string, unknown>>): SkipCondition {
  const check = condition['checkPassed'];
  const designMode = condition['designMode'];

  if (designMode === 'agent' || designMode === 'attended') {
    return { designMode };
  }

  invariant(typeof check === 'string', 'the loader refuses a skip condition it does not read');

  return { checkPassed: check };
}

function buildRepos(file: ParsedRulesFile): ReadonlyMap<RepoName, RepoPolicy> {
  return new Map(
    Object.entries(file.repos).map(([repo, policy]): [RepoName, RepoPolicy] => [
      brandSchemas.repoName.parse(repo),
      { ships: policy.ships, recipes: policy.recipes },
    ]),
  );
}
