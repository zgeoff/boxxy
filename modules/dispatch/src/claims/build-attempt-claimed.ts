import { formatCanonicalJson } from '@boxxy/content-hash';
import { z } from 'zod';
import type { FactDraft, StoredWantedRun } from '../types.ts';

export interface AttemptClaimedInput {
  readonly run: StoredWantedRun;
  readonly attemptId: string;
  readonly pool: string;

  // the names of the limits the attempt took a seat in
  readonly seats: readonly string[];

  // the plug-in that declares the run's worker
  readonly plugin: string;

  // that plug-in's settings in the run's version; null when the deployment sets none
  readonly pluginSettings: unknown;
}

export function buildAttemptClaimed(input: AttemptClaimedInput): FactDraft {
  const run = input.run;

  const inputs =
    input.pluginSettings === null
      ? run.ranWith.inputs
      : {
          ...run.ranWith.inputs,
          [input.plugin]: formatCanonicalJson(z.json().parse(input.pluginSettings)),
        };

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
    with: { ...run.ranWith, inputs, recipe: run.recipe, input: run.input ?? null },
    seats: input.seats,
    pool: input.pool,
  };
}
