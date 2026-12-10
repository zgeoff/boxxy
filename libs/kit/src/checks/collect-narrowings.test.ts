import { expect, test } from 'bun:test';
import { collectNarrowings } from './collect-narrowings.ts';
import type { Narrowing } from './collect-narrowings.ts';
import type { JsonSchema } from './types.ts';

interface Pair {
  readonly title: string;
  readonly before: JsonSchema;
  readonly after: JsonSchema;
}

interface Found extends Pair {
  readonly expected: readonly Narrowing[];
}

test.each<Pair>([
  {
    title: 'an added optional field',
    before: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    after: {
      type: 'object',
      properties: { text: { type: 'string' }, note: { type: 'string' } },
      required: ['text'],
    },
  },
  {
    title: 'an added enum member',
    before: { type: 'string', enum: ['x'] },
    after: { type: 'string', enum: ['x', 'y'] },
  },
  {
    title: 'a field that turns nullable',
    before: { type: 'string' },
    after: { anyOf: [{ type: 'string' }, { type: 'null' }] },
  },
  {
    title: 'an integer that turns a number',
    before: { type: 'integer' },
    after: { type: 'number' },
  },
  {
    title: 'a longer maximum length',
    before: { type: 'string', maxLength: 5 },
    after: { type: 'string', maxLength: 10 },
  },
  {
    title: 'a dropped minimum',
    before: { type: 'number', minimum: 1 },
    after: { type: 'number' },
  },
  {
    title: 'a required field that turns optional',
    before: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    after: { type: 'object', properties: { text: { type: 'string' } } },
  },
  {
    title: 'a lower bound that turns inclusive at the same value',
    before: { type: 'number', exclusiveMinimum: 5 },
    after: { type: 'number', minimum: 5 },
  },
  {
    title: 'an enum rewritten as a union of the same values',
    before: { type: 'string', enum: ['red', 'green'] },
    after: {
      anyOf: [
        { type: 'string', const: 'red' },
        { type: 'string', const: 'green' },
      ],
    },
  },
  {
    title: 'a tagged exclusive union whose branch gains an optional field',
    before: {
      oneOf: [
        { type: 'object', properties: { kind: { const: 'a' } }, required: ['kind'] },
        { type: 'object', properties: { kind: { const: 'b' } }, required: ['kind'] },
      ],
    },
    after: {
      oneOf: [
        {
          type: 'object',
          properties: { kind: { const: 'a' }, note: { type: 'string' } },
          required: ['kind'],
        },
        { type: 'object', properties: { kind: { const: 'b' } }, required: ['kind'] },
      ],
    },
  },
  {
    title: 'a recursive schema that keeps its fields',
    before: {
      type: 'object',
      properties: { value: { type: 'string' }, children: { type: 'array', items: { $ref: '#' } } },
    },
    after: {
      type: 'object',
      properties: {
        value: { type: 'string' },
        children: { type: 'array', items: { $ref: '#' } },
        note: { type: 'string' },
      },
    },
  },
  {
    title: 'a recursive reference with a keyword beside it',
    before: {
      type: 'object',
      properties: { next: { $ref: '#', description: 'the next one' } },
    },
    after: {
      type: 'object',
      properties: { next: { $ref: '#', description: 'the next one' }, note: { type: 'string' } },
    },
  },
  {
    title: 'a tagged exclusive union of references',
    before: {
      oneOf: [{ $ref: '#/$defs/first' }, { $ref: '#/$defs/second' }],
      $defs: {
        first: { type: 'object', properties: { kind: { const: 'a' } }, required: ['kind'] },
        second: { type: 'object', properties: { kind: { const: 'b' } }, required: ['kind'] },
      },
    },
    after: {
      oneOf: [{ $ref: '#/$defs/first' }, { $ref: '#/$defs/second' }],
      $defs: {
        first: {
          type: 'object',
          properties: { kind: { const: 'a' }, note: { type: 'string' } },
          required: ['kind'],
        },
        second: { type: 'object', properties: { kind: { const: 'b' } }, required: ['kind'] },
      },
    },
  },
  {
    title: 'a step that divides the old step',
    before: { type: 'number', multipleOf: 4 },
    after: { type: 'number', multipleOf: 2 },
  },
  {
    title: 'a strict object that turns loose',
    before: { type: 'object', properties: {}, additionalProperties: false },
    after: { type: 'object', properties: {}, additionalProperties: {} },
  },
])('#collectNarrowings finds nothing in $title, which only grows', (row) => {
  expect(collectNarrowings(row.before, row.after, 'grows')).toStrictEqual([]);
});

test.each<Found>([
  {
    title: 'a removed field',
    before: { type: 'object', properties: { text: { type: 'string' } } },
    after: { type: 'object', properties: {} },
    expected: [{ path: 'text', change: 'narrowed' }],
  },
  {
    title: 'a field that turns required',
    before: { type: 'object', properties: { text: { type: 'string' } } },
    after: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    expected: [{ path: 'text', change: 'narrowed' }],
  },
  {
    title: 'a field that changes type',
    before: { type: 'object', properties: { text: { type: 'string' } } },
    after: { type: 'object', properties: { text: { type: 'number' } } },
    expected: [{ path: 'text', change: 'narrowed' }],
  },
  {
    title: 'a lost enum member',
    before: { type: 'string', enum: ['x', 'y'] },
    after: { type: 'string', enum: ['x'] },
    expected: [{ path: '', change: 'narrowed' }],
  },
  {
    title: 'a shorter maximum length',
    before: { type: 'string', maxLength: 10 },
    after: { type: 'string', maxLength: 5 },
    expected: [{ path: '', change: 'narrowed' }],
  },
  {
    title: 'a new minimum',
    before: { type: 'number' },
    after: { type: 'number', minimum: 1 },
    expected: [{ path: '', change: 'narrowed' }],
  },
  {
    title: 'a new pattern',
    before: { type: 'string' },
    after: { type: 'string', pattern: '^a' },
    expected: [{ path: '', change: 'narrowed' }],
  },
  {
    title: 'a field that loses its null',
    before: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    after: { type: 'string' },
    expected: [{ path: '', change: 'narrowed' }],
  },
  {
    title: 'a type on a schema that had none',
    before: {},
    after: { type: 'string' },
    expected: [{ path: '', change: 'narrowed' }],
  },
  {
    title: 'a narrowed field of an array item',
    before: {
      type: 'array',
      items: { type: 'object', properties: { text: { type: 'string' } } },
    },
    after: {
      type: 'array',
      items: { type: 'object', properties: { text: { type: 'number' } } },
    },
    expected: [{ path: '[].text', change: 'narrowed' }],
  },
  {
    title: 'a narrowed nested field',
    before: {
      type: 'object',
      properties: { text: { type: 'object', properties: { note: { type: 'string' } } } },
    },
    after: {
      type: 'object',
      properties: { text: { type: 'object', properties: {} } },
    },
    expected: [{ path: 'text.note', change: 'narrowed' }],
  },
  {
    title: 'an added required field',
    before: { type: 'object', properties: {} },
    after: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    expected: [{ path: 'text', change: 'required' }],
  },
  {
    title: 'an added field with a default',
    before: { type: 'object', properties: {} },
    after: { type: 'object', properties: { text: { type: 'string', default: 'x' } } },
    expected: [{ path: 'text', change: 'required' }],
  },
  {
    title: 'a tuple element that changes type',
    before: { type: 'array', prefixItems: [{ type: 'string' }], items: false },
    after: { type: 'array', prefixItems: [{ type: 'number' }], items: false },
    expected: [{ path: '[0]', change: 'narrowed' }],
  },
  {
    title: 'a record value that changes type',
    before: {
      type: 'object',
      propertyNames: { type: 'string' },
      additionalProperties: { type: 'string' },
    },
    after: {
      type: 'object',
      propertyNames: { type: 'string' },
      additionalProperties: { type: 'number' },
    },
    expected: [{ path: '*', change: 'narrowed' }],
  },
  {
    title: 'a field behind a recursive reference that changes type',
    before: {
      type: 'object',
      properties: { value: { $ref: '#/$defs/tree' } },
      $defs: {
        tree: {
          type: 'object',
          properties: {
            value: { type: 'string' },
            children: { type: 'array', items: { $ref: '#/$defs/tree' } },
          },
        },
      },
    },
    after: {
      type: 'object',
      properties: { value: { $ref: '#/$defs/tree' } },
      $defs: {
        tree: {
          type: 'object',
          properties: {
            value: { type: 'number' },
            children: { type: 'array', items: { $ref: '#/$defs/tree' } },
          },
        },
      },
    },
    expected: [{ path: 'value.value', change: 'narrowed' }],
  },
  {
    title: 'a reference to a definition the schema lacks',
    before: { type: 'object', properties: { value: { $ref: '#/$defs/tree' } } },
    after: { type: 'object', properties: { value: { $ref: '#/$defs/tree' } }, required: [] },
    expected: [{ path: 'value', change: 'narrowed' }],
  },
  {
    title: 'a new step',
    before: { type: 'number' },
    after: { type: 'number', multipleOf: 2 },
    expected: [{ path: '', change: 'narrowed' }],
  },
  {
    title: 'a second pattern',
    before: { type: 'string', pattern: '^a' },
    after: { type: 'string', allOf: [{ pattern: '^a' }, { pattern: 'z$' }] },
    expected: [{ path: '', change: 'narrowed' }],
  },
  {
    title: 'a looser pattern, which the comparison cannot prove looser',
    before: { type: 'string', pattern: '^abc' },
    after: { type: 'string', pattern: '^a' },
    expected: [{ path: '', change: 'narrowed' }],
  },
  {
    title: 'an exclusive union whose branches overlap',
    before: { type: 'number' },
    after: { oneOf: [{ type: 'number' }, { type: 'integer' }] },
    expected: [{ path: '', change: 'narrowed' }],
  },
  {
    title: 'a schema that takes nothing',
    before: { type: 'string' },
    after: { not: {} },
    expected: [{ path: '', change: 'narrowed' }],
  },
  {
    title: 'a lower bound that turns exclusive at the same value',
    before: { type: 'number', minimum: 5 },
    after: { type: 'number', exclusiveMinimum: 5 },
    expected: [{ path: '', change: 'narrowed' }],
  },
  {
    title: 'a required field added inside one branch of a union',
    before: {
      anyOf: [
        { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
        { type: 'object', properties: { size: { type: 'number' } }, required: ['size'] },
      ],
    },
    after: {
      anyOf: [
        {
          type: 'object',
          properties: { text: { type: 'string' }, added: { type: 'string' } },
          required: ['text', 'added'],
        },
        { type: 'object', properties: { size: { type: 'number' } }, required: ['size'] },
      ],
    },
    expected: [{ path: 'added', change: 'required' }],
  },
  {
    title: 'an object that turns strict',
    before: { type: 'object', properties: {} },
    after: { type: 'object', properties: {}, additionalProperties: false },
    expected: [{ path: '*', change: 'narrowed' }],
  },
])('#collectNarrowings finds $title when the schema must grow', (row) => {
  expect(collectNarrowings(row.before, row.after, 'grows')).toStrictEqual(row.expected);
});

test.each<Pair>([
  {
    title: 'a field the flow drops',
    before: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    after: { type: 'object', properties: {} },
  },
  {
    title: 'a field the flow defaults',
    before: { type: 'object', properties: {} },
    after: { type: 'object', properties: { text: { type: 'string', default: 'x' } } },
  },
  {
    title: 'a field with no constraint, such as a transform',
    before: { type: 'object', properties: { text: {} }, required: ['text'] },
    after: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
  },
])('#collectNarrowings accepts $title', (row) => {
  expect(collectNarrowings(row.before, row.after, 'accepts')).toStrictEqual([]);
});

test.each<Found>([
  {
    title: 'a field the item lacks',
    before: { type: 'object', properties: {} },
    after: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    expected: [{ path: 'text', change: 'required' }],
  },
  {
    title: 'a field the item types otherwise',
    before: { type: 'object', properties: { text: { type: 'number' } }, required: ['text'] },
    after: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    expected: [{ path: 'text', change: 'narrowed' }],
  },
  {
    title: 'a field the item leaves optional',
    before: { type: 'object', properties: { text: { type: 'string' } } },
    after: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    expected: [{ path: 'text', change: 'narrowed' }],
  },
  {
    title: 'a field the strict flow input lacks',
    before: {
      type: 'object',
      properties: { text: { type: 'string' }, extra: { type: 'boolean' } },
      required: ['text', 'extra'],
      additionalProperties: false,
    },
    after: {
      type: 'object',
      properties: { text: { type: 'string' } },
      required: ['text'],
      additionalProperties: false,
    },
    expected: [{ path: 'extra', change: 'narrowed' }],
  },
])('#collectNarrowings refuses $title when the flow must accept the item', (row) => {
  expect(collectNarrowings(row.before, row.after, 'accepts')).toStrictEqual(row.expected);
});
