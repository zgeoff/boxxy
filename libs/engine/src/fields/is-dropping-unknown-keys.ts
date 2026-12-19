import type { z } from 'zod';

// true for a `z.object`, which strips unknown keys; false for a strict or loose object, or one with
// a catchall
export function isDroppingUnknownKeys(schema: z.ZodObject): boolean {
  return schema.def.catchall === undefined;
}
