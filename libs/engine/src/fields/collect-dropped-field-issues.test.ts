import { expect, test } from 'bun:test';
import { z } from 'zod';
import { collectDroppedFieldIssues } from './collect-dropped-field-issues.ts';

test.each<[string, z.ZodObject, object, string[]]>([
  [
    'names each key a stripping object would drop',
    z.object({ repo: z.string() }),
    { repo: 'acme/web', owner: 'ops', size: 2 },
    [
      'fields.owner: the item type has no field owner',
      'fields.size: the item type has no field size',
    ],
  ],
  [
    'adds that the call takes title beside fields',
    z.object({ repo: z.string() }),
    { title: 'A bug' },
    ['fields.title: the item type has no field title; pass title beside fields'],
  ],
  [
    'adds that the call takes body beside fields',
    z.object({ repo: z.string() }),
    { body: 'The login page loops.' },
    ['fields.body: the item type has no field body; pass body beside fields'],
  ],
  [
    'finds nothing when every key is in the shape',
    z.object({ repo: z.string(), owner: z.string().optional() }),
    { repo: 'acme/web', owner: 'ops' },
    [],
  ],
  [
    'finds nothing for a strict object, which refuses the key itself',
    z.strictObject({ repo: z.string() }),
    { owner: 'ops' },
    [],
  ],
  [
    'finds nothing for a loose object, which keeps the key',
    z.looseObject({ repo: z.string() }),
    { owner: 'ops' },
    [],
  ],
  [
    'finds nothing for an object with a catchall',
    z.object({ repo: z.string() }).catchall(z.number()),
    { size: 2 },
    [],
  ],
])('it %s', (_, schema, fields, expected) => {
  expect(collectDroppedFieldIssues(schema, fields)).toStrictEqual(expected);
});
