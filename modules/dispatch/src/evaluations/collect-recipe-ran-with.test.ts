import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import invariant from 'tiny-invariant';
import { buildMockVersion } from '../test-utils/build-mock-version.ts';
import { collectRecipeRanWith } from './collect-recipe-ran-with.ts';

test("it gives each recipe its worker, its function and each named file's content hash", () => {
  expect(collectRecipeRanWith(buildMockVersion())).toStrictEqual({
    'build-v1': {
      recipeHash: expect.stringMatching(/^[0-9a-f]{64}$/u),
      worker: 'agent',
      function: null,
      inputs: { 'prompts/build.md': createHash('sha256').update('Build the fix.').digest('hex') },
    },
  });
});

test("it gives a recipe a new hash when its settings change, and keeps it when a prompt's text does", () => {
  const base = buildMockVersion();
  const [recipe] = base.manifest.recipes;

  invariant(recipe, 'the mock version has no recipe');

  const settingsChanged = buildMockVersion({
    manifest: { recipes: [{ ...recipe, settings: { prompt: 'prompts/build-2.md' } }] },
  });

  const promptChanged = buildMockVersion({ files: new Map([['prompts/build.md', 'Build it.']]) });
  const hashOf = (version: typeof base) => collectRecipeRanWith(version)['build-v1']?.recipeHash;

  expect({
    settingsChanged: hashOf(settingsChanged) === hashOf(base),
    promptChanged: hashOf(promptChanged) === hashOf(base),
  }).toStrictEqual({ settingsChanged: false, promptChanged: true });
});
