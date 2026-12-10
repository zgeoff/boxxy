import type { FactDraft, StoredWantedRun } from '../types.ts';

export interface AttemptClaimedInput {
  readonly run: StoredWantedRun;
  readonly attemptId: string;
  readonly pool: string;

  // the names of the limits the attempt took a seat in
  readonly seats: readonly string[];
}

export function buildAttemptClaimed(input: AttemptClaimedInput): FactDraft {
  const run = input.run;

  return {
    type: 'attempt.claimed',
    item: run.item,
    version: run.version,
    try: run.try,
    attempt: {
      itemType: run.itemType,
      flow: run.flow,
      step: run.step,
      key: run.key,
      attemptId: input.attemptId,
      attempt: run.attempt,
    },
    with: { ...run.ranWith, recipe: run.recipe, input: run.input ?? null },
    seats: input.seats,
    pool: input.pool,
  };
}
