import type { Version } from '@boxxy/engine';
import type { StartRequest } from '@boxxy/model';
import invariant from 'tiny-invariant';
import type { StoredAttempt, StoredItem } from '../types.ts';
import { collectRecipeFiles } from '../utils/collect-recipe-files.ts';
import { buildStartOutcomes } from './build-start-outcomes.ts';

export interface StartRequestInput {
  readonly attempt: StoredAttempt;
  readonly item: StoredItem;

  // the version the attempt was claimed under
  readonly version: Version;
}

// The start request for the attempt, from the version it was claimed under. The attempt tick adds
// the worker's plug-in settings. An attempt under the key a try item's copy cuts at starts from what
// the past item's attempt recorded.
export function buildStartRequest(input: StartRequestInput): Omit<StartRequest, 'pluginSettings'> {
  const attempt = input.attempt;
  const copy = input.item.copy;
  const manifest = input.version.manifest;
  const recipe = manifest.recipes.find((candidate) => candidate.name === attempt.recipe);
  const outcomes = manifest.startOutcomes[attempt.step];

  invariant(recipe, `the version ${input.version.hash} has no recipe ${attempt.recipe}`);
  invariant(outcomes, `the version ${input.version.hash} has no step ${attempt.step}`);

  return {
    attemptId: attempt.attemptId,
    step: attempt.step,
    function: recipe.runs,
    settings: recipe.settings,
    files: collectRecipeFiles(input.version, recipe.name),
    input: attempt.input,
    outcomes: buildStartOutcomes(outcomes),
    context: {
      item: input.item.key,
      title: input.item.title,
      fields: collectTextFields(input.item.fields),
    },

    // the run's own returned attempt had already picked up the session its flow names
    continues:
      recipe.canContinue && attempt.resumable !== null ? attempt.resumable : attempt.continues,
    try: input.item.try === null ? null : { id: input.item.try },
    rerun: copy !== null && copy.at === attempt.key ? copy.rerun : null,
  };
}

// the item's text, number and boolean fields, as text
function collectTextFields(fields: Readonly<Record<string, unknown>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(fields).flatMap(([name, value]) =>
      typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
        ? [[name, String(value)]]
        : [],
    ),
  );
}
