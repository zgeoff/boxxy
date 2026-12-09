import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import { defineFlow } from '../flows/define-flow.ts';
import type { Flow, Input, Item } from '../types.ts';
import { defineItemType } from './define-item-type.ts';

test('it returns the item type it is given', () => {
  const writeFlow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'written' }),
  });

  const declaration = {
    name: 'article',
    schema: z.object({ brief: z.string(), urgent: z.boolean().default(false) }),
    flow: writeFlow,
  };

  expect(defineItemType(declaration)).toBe(declaration);
});

test('it refuses the type of a constant flow whose input needs a field the item type lacks', () => {
  const schema = z.object({ repo: z.string() });

  const repoFlow = defineFlow({
    name: 'repo',
    input: z.object({ repo: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  });

  const specFlow = defineFlow({
    name: 'spec',
    input: z.object({ repo: z.string(), spec: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  });

  type Declaration = Parameters<typeof defineItemType<'bug', typeof schema>>[0];

  type ConstantFlow = Extract<Declaration, { readonly flow: unknown }>['flow'];

  expectTypeOf(repoFlow).toExtend<ConstantFlow>();
  expectTypeOf(specFlow).not.toExtend<ConstantFlow>();
});

test('it refuses the type of a route to a flow whose input needs a field the item type lacks', () => {
  const schema = z.object({ repo: z.string() });

  const repoFlow = defineFlow({
    name: 'repo',
    input: z.object({ repo: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  });

  const specFlow = defineFlow({
    name: 'spec',
    input: z.object({ repo: z.string(), spec: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  });

  type Declaration = Parameters<typeof defineItemType<'bug', typeof schema>>[0];

  type Route = Extract<Declaration, { readonly route: unknown }>['route'];

  expectTypeOf(() => repoFlow).toExtend<Route>();
  expectTypeOf(() => specFlow).not.toExtend<Route>();
});

test('it refuses the type of an item type with both a constant flow and a route', () => {
  const schema = z.object({ repo: z.string() });

  const repoFlow = defineFlow({
    name: 'repo',
    input: z.object({ repo: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  });

  type Declaration = Parameters<typeof defineItemType<'bug', typeof schema>>[0];

  expectTypeOf({ name: 'bug' as const, schema, flow: repoFlow }).toExtend<Declaration>();

  expectTypeOf({
    name: 'bug' as const,
    schema,
    flow: repoFlow,
    route: () => repoFlow,
  }).not.toExtend<Declaration>();
});

test('it types a constant flow that reads no field for an item type with fields', () => {
  const schema = z.object({ repo: z.string() });

  const plainFlow = defineFlow({
    name: 'plain',
    input: z.object({}),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  });

  type Declaration = Parameters<typeof defineItemType<'bug', typeof schema>>[0];

  type ConstantFlow = Extract<Declaration, { readonly flow: unknown }>['flow'];

  expectTypeOf(plainFlow).toExtend<ConstantFlow>();
});

test('it types a route from either of two item types to a flow whose input is their union', () => {
  const bugSchema = z.object({ repo: z.string(), spec: z.string(), severity: z.number() });
  const refactorSchema = z.object({ repo: z.string(), spec: z.string(), scope: z.string() });

  const repoFlow: Flow<z.output<typeof bugSchema> | z.output<typeof refactorSchema>> = defineFlow({
    name: 'repo',
    input: z.object({ repo: z.string(), spec: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'done' }),
  });

  const bug = defineItemType({ name: 'bug', schema: bugSchema, route: () => repoFlow });
  const refactor = defineItemType({ name: 'refactor', schema: refactorSchema, flow: repoFlow });

  expectTypeOf<Input<typeof repoFlow>>().toEqualTypeOf<
    Item<typeof bug>['fields'] | Item<typeof refactor>['fields']
  >();
});

test('it types an item of an item type by its name and its schema', () => {
  const writeFlow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: () => ({ kind: 'end', reason: 'written' }),
  });

  const article = defineItemType({
    name: 'article',
    schema: z.object({ brief: z.string(), urgent: z.boolean().default(false) }),
    flow: writeFlow,
  });

  expectTypeOf<Item<typeof article>>().toEqualTypeOf<{
    readonly key: string;
    readonly type: 'article';
    readonly title: string;
    readonly body: string;
    readonly fields: { brief: string; urgent: boolean };
  }>();
});
