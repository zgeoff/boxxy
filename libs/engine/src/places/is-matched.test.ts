import { expect, test } from 'bun:test';
import { defineItemType, defineStep, defineWorker } from '@boxxy/kit';
import type { Match } from '@boxxy/kit';
import { z } from 'zod';
import { isMatched } from './is-matched.ts';

function setupTest() {
  const build = defineStep({
    name: 'build',
    input: z.object({}),
    outcomes: { built: z.object({}) },
  });

  const review = defineStep({
    name: 'review',
    input: z.object({}),
    outcomes: { passed: z.object({}) },
  });

  return {
    build,
    review,
    agent: defineWorker({ name: 'agent', settings: z.object({}) }),
    bug: defineItemType({
      name: 'bug',
      schema: z.object({ urgent: z.boolean(), repo: z.string() }),
      flow: {
        name: 'fix',
        input: z.object({}),
        steps: {},
        recipes: {},
        run: () => ({ kind: 'end', reason: 'done' }),
      },
    }),
    bag: {
      type: 'bug',
      step: 'build',
      recipe: 'build-v1',
      worker: 'agent',
      version: 'live',
      urgent: 'true',
      repo: 'acme/widgets',
    },
  };
}

test('it matches every run with an empty match', () => {
  const ctx = setupTest();

  expect(isMatched({}, ctx.bag)).toBeTrue();
});

test('it matches a run by the names of the kit objects it lists', () => {
  const ctx = setupTest();
  const match: Match = { step: [ctx.review, ctx.build], worker: ctx.agent, type: ctx.bug };

  expect(isMatched(match, ctx.bag)).toBeTrue();
});

test('it refuses a run whose step the match leaves out', () => {
  const ctx = setupTest();

  expect(isMatched({ step: ctx.review }, ctx.bag)).toBeFalse();
});

test('it refuses a run of another version', () => {
  const ctx = setupTest();

  expect(isMatched({ version: 'draft' }, ctx.bag)).toBeFalse();
});

test('it matches an item field by its value as text', () => {
  const ctx = setupTest();

  expect(
    isMatched({ item: { urgent: true, repo: ['acme/gears', 'acme/widgets'] } }, ctx.bag),
  ).toBeTrue();
});

test('it refuses a run whose item field holds another value', () => {
  const ctx = setupTest();

  expect(isMatched({ item: { urgent: false } }, ctx.bag)).toBeFalse();
});

test('it refuses a run whose bag lacks the item field', () => {
  const ctx = setupTest();

  expect(isMatched({ item: { severity: 1 } }, ctx.bag)).toBeFalse();
});

test('it matches a run by the names a manifest match lists', () => {
  const ctx = setupTest();

  expect(isMatched({ step: ['review', 'build'], worker: ['agent'] }, ctx.bag)).toBeTrue();
});

test('it refuses a run whose step a manifest match leaves out', () => {
  const ctx = setupTest();

  expect(isMatched({ step: ['review'] }, ctx.bag)).toBeFalse();
});
