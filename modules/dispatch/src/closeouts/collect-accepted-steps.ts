import type {
  AttemptRow,
  Instant,
  ItemKindName,
  KindRules,
  LeverRow,
  PhaseName,
  PipelineStep,
  Settled,
} from '@boxxy/model';
import { collectRetries, collectSettled, findPosition } from '@boxxy/model';

interface AcceptedStepsInput {
  readonly kinds: ReadonlyMap<ItemKindName, Pick<KindRules, 'pipeline'>>;

  // the item's kind now, before the attempt settles
  readonly kind: ItemKindName;

  // the attempt that closes out, and every other attempt of the item
  readonly attempt: AttemptRow;
  readonly attempts: readonly AttemptRow[];
  readonly levers: readonly LeverRow[];
  readonly now: Instant;
}

const acceptedOutcome = 'accepted';

// The step the item stands at once the attempt settles `accepted` and sets each kind. A kind whose
// pipeline then leaves the item at an end or a hold has no entry. When the item's own kind holds
// on `accepted`, the hold withholds the kind change, so no kind has an entry.
export function collectAcceptedSteps(
  input: AcceptedStepsInput,
): ReadonlyMap<ItemKindName, PipelineStep> {
  const accepted: Settled = {
    phase: input.attempt.phase,
    outcome: acceptedOutcome,
    endedAt: input.now,
  };

  const attempts = [
    ...collectSettled(input.attempts.filter((each) => each.id !== input.attempt.id)),
    accepted,
  ];

  const retries = collectRetries(input.levers);

  const current = findPosition({
    pipeline: input.kinds.get(input.kind)?.pipeline ?? null,
    attempts,
    retries,
    now: input.now,
  });

  if (current.kind === 'hold') {
    return new Map();
  }

  return new Map(
    [...input.kinds].flatMap(([kind, rules]): [ItemKindName, PipelineStep][] => {
      const position = findPosition({
        pipeline: rules.pipeline,
        attempts,
        retries,
        now: input.now,
      });

      const step =
        position.kind === 'phase' ? findPhaseStep(rules.pipeline.steps, position.phase) : undefined;

      return step === undefined ? [] : [[kind, step]];
    }),
  );
}

function findPhaseStep(steps: readonly PipelineStep[], phase: PhaseName): PipelineStep | undefined {
  return steps.find((step) => step.phase === phase);
}
