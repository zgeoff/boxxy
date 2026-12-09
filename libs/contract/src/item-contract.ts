import { itemEditedSchema } from '@boxxy/model';
import { z } from 'zod';
import { buildProcedure } from './build-procedure.ts';
import { declaredErrors } from './declared-errors.ts';
import { fieldsSchema, itemKeySchema, itemSchema } from './item-schema.ts';

const itemSummarySchema = itemSchema.omit({ body: true, fields: true });

export const itemContract = {
  file: buildProcedure('item.file')
    .errors({ fields_refused: declaredErrors.fields_refused })
    .input(
      z.object({
        type: z.string().min(1).describe('The item type to file.'),
        key: z.string().min(1).describe("The caller's stable key: a repeat files nothing."),
        title: z.string().min(1),
        body: z.string().optional(),
        fields: fieldsSchema.describe("The fields the item type's schema parses."),
      }),
    )
    .output(
      z.object({
        item: itemKeySchema,
        filed: z.boolean().describe('False when the key was already filed.'),
      }),
    ),

  send: buildProcedure('item.send')
    .errors({
      item_not_found: declaredErrors.item_not_found,
      item_ended: declaredErrors.item_ended,
      message_unknown: declaredErrors.message_unknown,
      message_refused: declaredErrors.message_refused,
    })
    .input(
      z.object({
        item: itemKeySchema,
        message: z.string().min(1).describe("The message's name in the flow's `receives`."),
        value: z.unknown().describe("The value the flow's schema for the message parses."),
      }),
    )
    .output(
      z.object({
        item: itemKeySchema,
        message: z.string(),
        sequence: z.number().int().describe('The record sequence of the `message.received` fact.'),
      }),
    ),

  get: buildProcedure('item.get')
    .errors({ item_not_found: declaredErrors.item_not_found })
    .input(z.object({ item: itemKeySchema }))
    .output(itemSchema),

  list: buildProcedure('item.list')
    .input(
      z.object({
        type: z.string().min(1).optional().describe('Only items of this item type.'),
        live: z.boolean().optional().describe('Only live items when true, only ended when false.'),
      }),
    )
    .output(z.object({ items: z.array(itemSummarySchema) })),

  edit: buildProcedure('item.edit')
    .errors({
      item_not_found: declaredErrors.item_not_found,
      item_ended: declaredErrors.item_ended,
      fields_refused: declaredErrors.fields_refused,
    })
    .input(
      z.object({
        item: itemKeySchema,
        title: z.string().min(1).optional(),
        body: z.string().optional(),
        fields: fieldsSchema.optional().describe('The whole new fields, which replace the old.'),
      }),
    )
    .output(z.object({ item: itemKeySchema, changed: itemEditedSchema.unwrap().shape.changed })),

  close: buildProcedure('item.close')
    .errors({
      item_not_found: declaredErrors.item_not_found,
      item_ended: declaredErrors.item_ended,
    })
    .input(
      z.object({
        item: itemKeySchema,
        reason: z.string().min(1).describe('Why the item closes, in one sentence.'),
      }),
    )
    .output(z.object({ item: itemKeySchema })),
};
