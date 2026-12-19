import type { z } from 'zod';
import { isDroppingUnknownKeys } from './is-dropping-unknown-keys.ts';

// The top-level keys the call takes beside its fields, which a caller can put in fields by mistake.
const callKeys = new Set(['title', 'body']);

// One issue for each key of `fields` that the schema would drop: none when the schema has a
// catchall, which keeps or refuses the keys itself.
export function collectDroppedFieldIssues(schema: z.ZodObject, fields: object): string[] {
  if (!isDroppingUnknownKeys(schema)) {
    return [];
  }

  return Object.keys(fields)
    .filter((key) => !Object.hasOwn(schema.shape, key))
    .map((key) =>
      callKeys.has(key)
        ? `fields.${key}: the item type has no field ${key}; pass ${key} beside fields`
        : `fields.${key}: the item type has no field ${key}`,
    );
}
