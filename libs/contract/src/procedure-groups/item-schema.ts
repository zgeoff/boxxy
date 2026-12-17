import { z } from 'zod';

export const itemKeySchema = z.string().min(1).describe("The item's key, such as item-412.");
export const fieldsSchema = z.record(z.string(), z.unknown());

export const bodyInputSchema = z
  .string()
  .optional()
  .describe("The item's text, its one body. Fields with a body key are refused.");

export const keysSchema = z.array(z.string());
export const countSchema = z.number().int();

// The engine owns a verdict's full shape; the contract reads its kind.
export const verdictSchema = z.looseObject({ kind: z.string() });

export const itemSchema = z.object({
  item: itemKeySchema,
  type: z.string().describe("The item's item type."),
  title: z.string(),
  body: z.string().nullable(),
  fields: fieldsSchema.describe("The item's fields, as its item type's schema parsed them."),
  live: z.boolean().describe('True until the item ends.'),
});
