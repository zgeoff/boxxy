import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import { defineFlow } from '../flows/define-flow.ts';
import { defineItemType } from '../item-types/define-item-type.ts';
import type { AnyItemType, Item, ItemFieldsOf, Match } from '../types.ts';
import { defineWorker } from '../workers/define-worker.ts';
import { defineLimit } from './define-limit.ts';

test('it returns the limit it is given', () => {
  const agentSession = defineWorker({ name: 'agent-session', settings: z.object({}) });
  const declaration = { name: 'agent-sessions', max: 7, counts: { worker: agentSession } };

  expect(defineLimit(declaration)).toBe(declaration);
});

test('it types the fields a limit counts by the item type it names', () => {
  const bug = defineItemType({
    name: 'bug',
    schema: z.object({ repo: z.string(), severity: z.number() }),
    route: () => repoFlow,
  });

  const repoFlow = defineFlow({
    name: 'repo',
    input: z.object({ repo: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  });

  const bugsPerRepo = defineLimit({
    name: 'bugs-per-repo',
    max: 2,
    counts: { type: bug, item: { repo: 'acme/web' } },
  });

  expectTypeOf<ItemFieldsOf<typeof bugsPerRepo.counts>>().toEqualTypeOf<
    Item<typeof bug>['fields']
  >();
});

test('it refuses the type of a limit that counts a field its item type lacks', () => {
  const bug = defineItemType({
    name: 'bug',
    schema: z.object({ repo: z.string() }),
    route: () => repoFlow,
  });

  const repoFlow = defineFlow({
    name: 'repo',
    input: z.object({ repo: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  });

  type Counts<Filter extends Readonly<Record<string, string>>> = Parameters<
    typeof defineLimit<{ type: typeof bug; item: Filter }>
  >[0]['counts'];

  expectTypeOf({ type: bug, item: { repo: 'acme/web' } }).toExtend<Counts<{ repo: string }>>();
  expectTypeOf({ type: bug, item: { team: 'web' } }).not.toExtend<Counts<{ team: string }>>();
});

test('it refuses the type of a limit whose match is typed as any match', () => {
  const bug = defineItemType({
    name: 'bug',
    schema: z.object({ repo: z.string() }),
    route: () => repoFlow,
  });

  const repoFlow = defineFlow({
    name: 'repo',
    input: z.object({ repo: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  });

  const counts: Match = { type: bug, item: { team: 'web' } };

  expectTypeOf(counts).not.toExtend<Parameters<typeof defineLimit<Match>>[0]['counts']>();
});

test('it refuses the type of a limit that matches a field of an item type typed as any', () => {
  const repoFlow = defineFlow({
    name: 'repo',
    input: z.object({ repo: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  });

  const bug: AnyItemType = defineItemType({
    name: 'bug',
    schema: z.object({ repo: z.string() }),
    flow: repoFlow,
  });

  type Counts = Parameters<typeof defineLimit<{ type: AnyItemType; item: { team: string } }>>[0];

  expectTypeOf({ type: bug, item: { team: 'web' } }).not.toExtend<Counts['counts']>();
});
