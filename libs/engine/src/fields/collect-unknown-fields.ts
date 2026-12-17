import type { z } from 'zod';

// The top-level keys of `fields` that the schema would drop. A schema with a catchall keeps or
// refuses each unknown key itself, so it drops none.
export function collectUnknownFields(schema: z.ZodObject, fields: object): string[] {
  if (schema.def.catchall !== undefined) {
    return [];
  }

  return Object.keys(fields).filter((key) => !Object.hasOwn(schema.shape, key));
}
