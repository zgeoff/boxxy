import { expect, test } from 'bun:test';
import { defineFlow, defineItemType } from '@boxxy/kit';
import { z } from 'zod';
import { route } from './route.ts';

function setupTest() {
  const quickFlow = defineFlow({
    name: 'quick',
    input: z.object({ repo: z.string() }),
    steps: {},
    recipes: {},
    run() {},
  });

  const carefulFlow = defineFlow({
    name: 'careful',
    input: z.object({ repo: z.string(), owner: z.string() }),
    steps: {},
    recipes: {},
    run() {},
  });

  return { quickFlow, carefulFlow };
}

test('it routes a valid item to the constant flow of its item type', () => {
  const ctx = setupTest();

  const bug = defineItemType({
    name: 'bug',
    schema: z.object({ repo: z.string() }),
    flow: ctx.quickFlow,
  });

  const routed = route({
    itemType: bug,
    item: { key: 'bug-1', type: 'bug', title: 'A bug', body: '', fields: { repo: 'acme/web' } },
    refuseUnknownFields: false,
  });

  expect(routed).toStrictEqual({ ok: true, value: { flow: 'quick' } });
});

test('it routes an item to the flow its item type route picks from the parsed fields', () => {
  const ctx = setupTest();

  const bug = defineItemType({
    name: 'bug',
    schema: z.object({ repo: z.string(), owner: z.string().default('nobody') }),
    route: (item) => (item.fields.owner === 'nobody' ? ctx.quickFlow : ctx.carefulFlow),
  });

  const routed = route({
    itemType: bug,
    item: {
      key: 'bug-1',
      type: 'bug',
      title: 'A bug',
      body: '',
      fields: { repo: 'acme/web', owner: 'ops' },
    },
    refuseUnknownFields: false,
  });

  expect(routed).toStrictEqual({ ok: true, value: { flow: 'careful' } });
});

test('it faults with fields-refused when the item type schema refuses the fields', () => {
  const ctx = setupTest();

  const bug = defineItemType({
    name: 'bug',
    schema: z.object({ repo: z.string() }),
    flow: ctx.quickFlow,
  });

  const routed = route({
    itemType: bug,
    item: { key: 'bug-1', type: 'bug', title: 'A bug', body: '', fields: {} },
    refuseUnknownFields: false,
  });

  expect(routed).toStrictEqual({
    ok: false,
    failure: {
      kind: 'fields-refused',
      issues: ['fields.repo: Invalid input: expected string, received undefined'],
    },
  });
});

test('it faults with fields-refused when the picked flow input refuses the fields', () => {
  const acmeFlow = defineFlow({
    name: 'acme',
    input: z.object({ repo: z.string().startsWith('acme/') }),
    steps: {},
    recipes: {},
    run() {},
  });

  const bug = defineItemType({
    name: 'bug',
    schema: z.object({ repo: z.string() }),
    route: () => acmeFlow,
  });

  const routed = route({
    itemType: bug,
    item: { key: 'bug-1', type: 'bug', title: 'A bug', body: '', fields: { repo: 'globex/web' } },
    refuseUnknownFields: false,
  });

  expect(routed).toStrictEqual({
    ok: false,
    failure: {
      kind: 'fields-refused',
      issues: ['fields.repo: Invalid string: must start with "acme/"'],
    },
  });
});

test('it faults with threw when the item type route throws', () => {
  const bug = defineItemType({
    name: 'bug',
    schema: z.object({ repo: z.string() }),
    route: () => {
      throw new Error('no route for this repo');
    },
  });

  const routed = route({
    itemType: bug,
    item: { key: 'bug-1', type: 'bug', title: 'A bug', body: '', fields: { repo: 'acme/web' } },
    refuseUnknownFields: false,
  });

  expect(routed).toStrictEqual({
    ok: false,
    failure: { kind: 'threw', message: 'no route for this repo' },
  });
});

test.each([
  [
    'a field the schema lacks',
    { repo: 'acme/web', owner: 'ops' },
    ['fields.owner: the item type has no field owner'],
  ],
  [
    'a body in the fields',
    { repo: 'acme/web', body: 'Steps to reproduce' },
    ['fields.body: the item type has no field body; pass body beside fields'],
  ],
  [
    'a title in the fields',
    { repo: 'acme/web', title: 'A bug' },
    ['fields.title: the item type has no field title; pass title beside fields'],
  ],
] as const)('it refuses %s when it refuses unknown fields', (_name, fields, issues) => {
  const ctx = setupTest();

  const bug = defineItemType({
    name: 'bug',
    schema: z.object({ repo: z.string() }),
    flow: ctx.quickFlow,
  });

  const routed = route({
    itemType: bug,
    item: { key: 'bug-1', type: 'bug', title: 'A bug', body: '', fields },
    refuseUnknownFields: true,
  });

  expect(routed).toStrictEqual({ ok: false, failure: { kind: 'fields-refused', issues } });
});

test('it routes fields its schema would drop when it does not refuse unknown fields', () => {
  const ctx = setupTest();

  const bug = defineItemType({
    name: 'bug',
    schema: z.object({ repo: z.string() }),
    flow: ctx.quickFlow,
  });

  const routed = route({
    itemType: bug,
    item: {
      key: 'bug-1',
      type: 'bug',
      title: 'A bug',
      body: '',
      fields: { repo: 'acme/web', body: 'Steps to reproduce' },
    },
    refuseUnknownFields: false,
  });

  expect(routed).toStrictEqual({ ok: true, value: { flow: 'quick' } });
});

test.each([
  ['keeps', z.looseObject({ repo: z.string() }), { ok: true, value: { flow: 'quick' } }],
  [
    'refuses',
    z.strictObject({ repo: z.string() }),
    {
      ok: false,
      failure: { kind: 'fields-refused', issues: ['fields: Unrecognized key: "owner"'] },
    },
  ],
] as const)('it leaves unknown fields to a schema that %s them', (_name, schema, expected) => {
  const ctx = setupTest();
  const bug = defineItemType({ name: 'bug', schema, flow: ctx.quickFlow });

  const routed = route({
    itemType: bug,
    item: {
      key: 'bug-1',
      type: 'bug',
      title: 'A bug',
      body: '',
      fields: { repo: 'acme/web', owner: 'ops' },
    },
    refuseUnknownFields: true,
  });

  expect(routed).toStrictEqual(expected);
});
