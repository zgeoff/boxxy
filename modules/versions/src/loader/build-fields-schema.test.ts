import { expect, test } from 'bun:test';
import type { JsonSchema } from '@boxxy/kit';
import { z } from 'zod';
import { buildFieldsSchema } from './build-fields-schema.ts';

function setupTest() {
  const owner = z.object({ name: z.string() });

  const outline: z.ZodObject = z.object({
    heading: z.string(),
    get sections() {
      return z.array(outline).optional();
    },
  });

  return { owner, outline };
}

test('it closes the root of an object that drops unknown keys, and leaves a nested object open', () => {
  const ctx = setupTest();
  const fields = buildFieldsSchema(z.object({ repo: z.string(), owner: ctx.owner }));

  expect(fields).toStrictEqual({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      repo: { type: 'string' },
      owner: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    },
    required: ['repo', 'owner'],
    additionalProperties: false,
  });
});

test.each<[string, z.ZodObject, JsonSchema]>([
  [
    'leaves a loose object open',
    z.looseObject({ repo: z.string() }),
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { repo: { type: 'string' } },
      required: ['repo'],
      additionalProperties: {},
    },
  ],
  [
    'keeps the catchall of an object that has one',
    z.object({ repo: z.string() }).catchall(z.number()),
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { repo: { type: 'string' } },
      required: ['repo'],
      additionalProperties: { type: 'number' },
    },
  ],
])('it %s', (_, schema, expected) => {
  expect(buildFieldsSchema(schema)).toStrictEqual(expected);
});

test('it closes the root when only an example holds a reference to the root', () => {
  const fields = buildFieldsSchema(
    z.object({ repo: z.string() }).meta({ examples: [{ repo: 'acme/web', $ref: '#' }] }),
  );

  expect(fields).toMatchObject({ additionalProperties: false });
});

test('it leaves open the root of a schema that refers to its root through a field named $ref', () => {
  const recursive: z.ZodObject = z.object({
    get $ref() {
      return recursive.optional();
    },
  });

  expect(buildFieldsSchema(recursive)).not.toHaveProperty('additionalProperties');
});

test('it leaves open the root of a schema that refers to its root through a field named examples', () => {
  const recursive: z.ZodObject = z.object({
    get examples() {
      return recursive.optional();
    },
  });

  expect(buildFieldsSchema(recursive)).not.toHaveProperty('additionalProperties');
});

test('it leaves open a root that is itself a reference to a definition', () => {
  const fields = buildFieldsSchema(z.object({ repo: z.string() }).meta({ id: 'fields' }));

  expect(fields).toStrictEqual({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $ref: '#/$defs/fields',
    $defs: {
      fields: { type: 'object', properties: { repo: { type: 'string' } }, required: ['repo'] },
    },
  });
});

test('it leaves open the root of a schema that refers to its root', () => {
  const ctx = setupTest();

  expect(buildFieldsSchema(ctx.outline)).toStrictEqual({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      heading: { type: 'string' },
      sections: { type: 'array', items: { $ref: '#' } },
    },
    required: ['heading'],
  });
});
