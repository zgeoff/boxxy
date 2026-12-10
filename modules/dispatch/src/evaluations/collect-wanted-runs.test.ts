import { expect, test } from 'bun:test';
import { definePool, defineRecipe, defineStep, defineWorker } from '@boxxy/kit';
import { z } from 'zod';
import { collectWantedRuns } from './collect-wanted-runs.ts';

function setupTest() {
  const build = defineStep({
    name: 'build',
    input: z.object({ spec: z.string() }),
    outcomes: { built: z.object({}) },
  });

  const review = defineStep({
    name: 'review',
    input: z.object({}),
    outcomes: { passed: z.object({}) },
  });

  const agent = defineWorker({ name: 'agent', settings: z.object({}) });

  return {
    recipes: [
      defineRecipe(build, {
        name: 'build-v1',
        worker: agent,
        settings: {},
        attempts: 2,
        timeoutMinutes: null,
      }),
      defineRecipe(review, {
        name: 'review-v1',
        worker: agent,
        settings: {},
        attempts: 2,
        timeoutMinutes: null,
      }),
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
    builds: definePool({
      name: 'builds',
      takes: { step: build },
      order: (run) => [run.item['urgent'] === true ? 0 : 1, run.wantedAt, run.filedAt],
    }),
  };
}

test('it gives a wanted start its field bag, its pool and its sort key', () => {
  const ctx = setupTest();

  expect(
    collectWantedRuns({
      item: { key: 'bx-1', type: 'bug', fields: { urgent: true }, filedAt: 500 },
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
      pools: [ctx.builds],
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
      pool: 'builds',
      sortKey: [0, 2000, 500],
    },
  ]);
});

test('it keeps the wanted time of a key the item already wants', () => {
  const ctx = setupTest();

  expect(
    collectWantedRuns({
      item: { key: 'bx-1', type: 'bug', fields: { urgent: true }, filedAt: 500 },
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
      pools: [ctx.builds],
      wantedTimes: [{ key: 'build/1', wantedAt: 1000 }],
      now: 9000,
    }),
  ).toStrictEqual([expect.objectContaining({ wantedAt: 1000, sortKey: [0, 1000, 500] })]);
});

test('it marks a wanted run of an item on a draft as a try', () => {
  const ctx = setupTest();

  expect(
    collectWantedRuns({
      item: { key: 'bx-1', type: 'bug', fields: {}, filedAt: 500 },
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
      pools: [ctx.builds],
      wantedTimes: [],
      now: 1000,
    }),
  ).toStrictEqual([expect.objectContaining({ key: 'build/1', try: true })]);
});

test('it gives a run that no pool takes neither a pool nor a sort key', () => {
  const ctx = setupTest();

  expect(
    collectWantedRuns({
      item: { key: 'bx-1', type: 'bug', fields: {}, filedAt: 500 },
      runsOn: 'live',
      intents: [
        {
          kind: 'start',
          key: 'review/1',
          step: 'review',
          recipe: 'review-v1',
          state: 'wanted',
          input: {},
          continues: null,
          fields: {},
        },
      ],
      recipes: ctx.recipes,
      ranWith: ctx.ranWith,
      pools: [ctx.builds],
      wantedTimes: [],
      now: 1000,
    }),
  ).toStrictEqual([expect.objectContaining({ key: 'review/1', pool: null, sortKey: null })]);
});

test('it skips every intent that is no wanted start', () => {
  const ctx = setupTest();

  expect(
    collectWantedRuns({
      item: { key: 'bx-1', type: 'bug', fields: {}, filedAt: 500 },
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
      pools: [ctx.builds],
      wantedTimes: [],
      now: 1000,
    }),
  ).toStrictEqual([]);
});
