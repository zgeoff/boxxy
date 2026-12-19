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
    refuseUnknownFields: true,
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
    refuseUnknownFields: true,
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
    refuseUnknownFields: true,
  });

  expect(routed).toStrictEqual({
    ok: false,
    failure: {
      kind: 'fields-refused',
      issues: ['fields.repo: Invalid input: expected string, received undefined'],
    },
  });
});

test('it faults with fields-refused that names the top-level body when the fields hold a body, even where the schema lets the key through', () => {
  const ctx = setupTest();

  const bug = defineItemType({
    name: 'bug',
    schema: z.looseObject({ repo: z.string() }),
    flow: ctx.quickFlow,
  });

  const routed = route({
    itemType: bug,
    item: {
      key: 'bug-1',
      type: 'bug',
      title: 'A bug',
      body: '',
      fields: { repo: 'acme/web', body: 'The login page loops.' },
    },
    refuseUnknownFields: true,
  });

  expect(routed).toStrictEqual({
    ok: false,
    failure: {
      kind: 'fields-refused',
      issues: ["fields.body: put the item's text in the top-level body field, the item's one body"],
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
    refuseUnknownFields: true,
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
    refuseUnknownFields: true,
  });

  expect(routed).toStrictEqual({
    ok: false,
    failure: { kind: 'threw', message: 'no route for this repo' },
  });
});

test.each([
  [
    'refuses a top-level key a stripping object would drop',
    true,
    z.object({ repo: z.string() }),
    {
      ok: false,
      failure: {
        kind: 'fields-refused',
        issues: ['fields.owner: the item type has no field owner'],
      },
    },
  ],
  [
    'routes a stripping object that drops the key when refusal is off, as for a copy or child filing',
    false,
    z.object({ repo: z.string() }),
    { ok: true, value: { flow: 'quick' } },
  ],
  [
    'routes a loose object that keeps the key',
    true,
    z.looseObject({ repo: z.string() }),
    { ok: true, value: { flow: 'quick' } },
  ],
  [
    'routes an object whose catchall takes the key',
    true,
    z.object({ repo: z.string() }).catchall(z.string()),
    { ok: true, value: { flow: 'quick' } },
  ],
  [
    "refuses with the schema's own issue for a strict object",
    true,
    z.strictObject({ repo: z.string() }),
    {
      ok: false,
      failure: { kind: 'fields-refused', issues: ['fields: Unrecognized key: "owner"'] },
    },
  ],
] as const)('it %s', (_, refuseUnknownFields, schema, expected) => {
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
    refuseUnknownFields,
  });

  expect(routed).toStrictEqual(expected);
});
