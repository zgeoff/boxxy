import { z } from 'zod';

export const itemKeySchema = z.string().min(1).describe("The item's key, such as item-412.");
export const fieldsSchema = z.record(z.string(), z.unknown());

export const bodyInputSchema = z
  .string()
  .optional()
  .describe(
    "The item's text, which the item's flow reads as its body, such as 'Logins loop after a password reset.'. It never goes in fields: fields with a body key are refused. Omit it to file an item with no text, or to keep the text on an edit.",
  );

export const keysSchema = z.array(z.string());
export const countSchema = z.number().int();

// The engine owns a verdict's full shape; the contract reads its kind.
export const verdictSchema = z.looseObject({ kind: z.string() });

export const itemSchema = z.object({
  item: itemKeySchema,
  type: z.string().describe("The item's item type."),
  title: z.string(),
  body: z.string().nullable(),
  fields: fieldsSchema.describe("The item's fields, as they were filed or last edited."),
  live: z.boolean().describe('True until the item ends.'),
});
