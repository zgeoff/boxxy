import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import { defineFlow } from '../flows/define-flow.ts';
import { defineItemType } from '../item-types/define-item-type.ts';
import { defineStep } from '../steps/define-step.ts';
import type { Item, Match, RunView } from '../types.ts';
import { definePool } from './define-pool.ts';

test('it returns the pool it is given', () => {
  const declaration = {
    name: 'all',
    takes: {},
    order: (run: RunView<Record<never, never>>) => [run.filedAt],
  };

  expect(definePool(declaration)).toBe(declaration);
});

test('it types the item of a run by the item type the pool takes', () => {
  const build = defineStep({
    name: 'build',
    input: z.object({ spec: z.string() }),
    outcomes: { built: z.object({}) },
  });

  const bug = defineItemType({
    name: 'bug',
    schema: z.object({ spec: z.string(), urgent: z.boolean() }),
    route: () => repoFlow,
  });

  const repoFlow = defineFlow({
    name: 'repo',
    input: z.object({ spec: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  });

  const builds = definePool({
    name: 'builds',
    takes: { step: build, type: bug },
    order: (run) => [run.item.urgent ? 0 : 1, run.wantedAt],
  });

  expectTypeOf<Parameters<typeof builds.order>[0]['item']>().toEqualTypeOf<
    Item<typeof bug>['fields']
  >();
});

test('it types the item of a run by each item type the pool takes', () => {
  const bug = defineItemType({
    name: 'bug',
    schema: z.object({ repo: z.string(), severity: z.number() }),
    route: () => repoFlow,
  });

  const refactor = defineItemType({
    name: 'refactor',
    schema: z.object({ repo: z.string(), scope: z.string() }),
    route: () => repoFlow,
  });

  const repoFlow = defineFlow({
    name: 'repo',
    input: z.object({ repo: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  });

  const changes = definePool({
    name: 'changes',
    takes: { type: [bug, refactor] },
    order: (run) => [run.item.repo, run.filedAt],
  });

  expectTypeOf<Parameters<typeof changes.order>[0]['item']>().toEqualTypeOf<
    Item<typeof bug>['fields'] | Item<typeof refactor>['fields']
  >();
});

test('it types the item of a run as any fields when the pool takes no item type', () => {
  const all = definePool({ name: 'all', takes: {}, order: (run) => [run.wantedAt] });

  expectTypeOf<Parameters<typeof all.order>[0]['item']>().toEqualTypeOf<
    Readonly<Record<string, unknown>>
  >();
});

test('it refuses the type of a pool that matches a field its item type lacks', () => {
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

  type Takes<Filter extends Readonly<Record<string, string>>> = Parameters<
    typeof definePool<{ type: typeof bug; item: Filter }>
  >[0]['takes'];

  expectTypeOf({ type: bug, item: { repo: 'acme/web' } }).toExtend<Takes<{ repo: string }>>();
  expectTypeOf({ type: bug, item: { team: 'web' } }).not.toExtend<Takes<{ team: string }>>();
});

test('it refuses the type of a pool whose match is typed as any match', () => {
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

  const takes: Match = { type: bug, item: { team: 'web' } };

  expectTypeOf(takes).not.toExtend<Parameters<typeof definePool<Match>>[0]['takes']>();
});
