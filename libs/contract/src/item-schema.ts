import { z } from 'zod';

export const itemKeySchema = z.string().min(1).describe("The item's key, such as item-412.");
export const fieldsSchema = z.record(z.string(), z.unknown());

export const itemSchema = z.object({
  item: itemKeySchema,
  type: z.string().describe("The item's item type."),
  title: z.string(),
  body: z.string().nullable(),
  fields: fieldsSchema.describe("The item's fields, as its item type's schema parsed them."),
  live: z.boolean().describe('True until the item ends.'),
});
