import { expect, test } from 'bun:test';
import { collectWantedRuns } from './collect-wanted-runs.ts';

function setupTest() {
  return {
    recipes: [
      { name: 'build-v1', worker: 'agent' },
      { name: 'review-v1', worker: 'agent' },
    ],
    ranWith: {
      'build-v1': {
        recipeHash: 'rh-build-1',
        worker: 'agent',
        function: null,
        inputs: { 'prompts/build.md': 'ch-prompt-1' },
      },
      'review-v1': { recipeHash: 'rh-review-1', worker: 'agent', function: null, inputs: {} },
    },
  };
}

test('it gives a wanted start its field bag and its wanted time', () => {
  const ctx = setupTest();

  expect(
    collectWantedRuns({
      item: { type: 'bug', fields: { urgent: true } },
      runsOn: 'live',
      intents: [
        {
          kind: 'start',
          key: 'build/1',
          step: 'build',
          recipe: 'build-v1',
          state: 'wanted',
          input: { spec: 'Fix the parser' },
          continues: null,
          fields: { lane: 'fast' },
        },
      ],
      recipes: ctx.recipes,
      ranWith: ctx.ranWith,
      wantedTimes: [],
      now: 2000,
    }),
  ).toStrictEqual([
    {
      key: 'build/1',
      step: 'build',
      recipe: 'build-v1',
      input: { spec: 'Fix the parser' },
      continues: null,
      fields: {
        urgent: 'true',
        lane: 'fast',
        type: 'bug',
        step: 'build',
        recipe: 'build-v1',
        worker: 'agent',
        version: 'live',
      },
      itemType: 'bug',
      try: false,
      ranWith: {
        recipeHash: 'rh-build-1',
        worker: 'agent',
        function: null,
        inputs: { 'prompts/build.md': 'ch-prompt-1' },
      },
      wantedAt: 2000,
    },
  ]);
});

test('it keeps the wanted time of a key the item already wants', () => {
  const ctx = setupTest();

  expect(
    collectWantedRuns({
      item: { type: 'bug', fields: { urgent: true } },
      runsOn: 'live',
      intents: [
        {
          kind: 'start',
          key: 'build/1',
          step: 'build',
          recipe: 'build-v1',
          state: 'wanted',
          input: { spec: 'Fix the parser' },
          continues: null,
          fields: {},
        },
      ],
      recipes: ctx.recipes,
      ranWith: ctx.ranWith,
      wantedTimes: [{ key: 'build/1', wantedAt: 1000 }],
      now: 9000,
    }),
  ).toStrictEqual([expect.objectContaining({ wantedAt: 1000 })]);
});

test('it marks a wanted run of an item on a draft as a try', () => {
  const ctx = setupTest();

  expect(
    collectWantedRuns({
      item: { type: 'bug', fields: {} },
      runsOn: 'draft',
      intents: [
        {
          kind: 'start',
          key: 'build/1',
          step: 'build',
          recipe: 'build-v1',
          state: 'wanted',
          input: { spec: 'Fix the parser' },
          continues: null,
          fields: {},
        },
      ],
      recipes: ctx.recipes,
      ranWith: ctx.ranWith,
      wantedTimes: [],
      now: 1000,
    }),
  ).toStrictEqual([expect.objectContaining({ key: 'build/1', try: true })]);
});

test('it skips every intent that is no wanted start', () => {
  const ctx = setupTest();

  expect(
    collectWantedRuns({
      item: { type: 'bug', fields: {} },
      runsOn: 'live',
      intents: [
        {
          kind: 'start',
          key: 'build/1',
          step: 'build',
          recipe: 'build-v1',
          state: 'going',
          input: { spec: 'Fix the parser' },
          continues: null,
          fields: {},
        },
        { kind: 'cancel', key: 'review/1' },
      ],
      recipes: ctx.recipes,
      ranWith: ctx.ranWith,
      wantedTimes: [],
      now: 1000,
    }),
  ).toStrictEqual([]);
});
