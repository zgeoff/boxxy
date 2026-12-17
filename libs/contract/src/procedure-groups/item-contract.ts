import { itemEditedSchema } from '@boxxy/model';
import { eventIterator } from '@orpc/contract';
import { z } from 'zod';
import { declaredErrors } from '../declared-errors.ts';
import { buildCLIDescription } from '../procedure-builder/build-cli-description.ts';
import { buildProcedure } from '../procedure-builder/build-procedure.ts';
import {
  countSchema,
  fieldsSchema,
  itemKeySchema,
  itemSchema,
  keysSchema,
  verdictSchema,
} from './item-schema.ts';

// The JSON kinds, object first. `z.json()` would write `$ref: "#"`, which in a tool's input schema
// points at the whole input. A record schema would copy the object and drop an own `__proto__` key.
const messageValueSchema = z.union([
  z
    .unknown()
    .refine((value) => {
      if (typeof value !== 'object' || value === null) {
        return false;
      }

      const prototype: unknown = Object.getPrototypeOf(value);

      return prototype === Object.prototype || prototype === null;
    })
    .meta({ type: 'object' }),
  z.array(z.unknown()),
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);

const itemSummarySchema = itemSchema.omit({ body: true, fields: true });
const limitSchema = z.object({ name: z.string(), max: countSchema, held: countSchema });

const wantedRunSchema = z.object({
  key: z.string(),
  state: z.enum(['wanted', 'going', 'used-up']),
  pool: z.string().nullable(),
  ahead: countSchema.nullable(),
  limits: z.array(limitSchema),
});

const watchedReportSchema = z.object({
  key: z.string().describe('The key the flow sent the report under.'),
  name: z.string().describe("The report's name in the flow."),
  value: z.unknown().describe("The value as the report's schema parsed it."),
});

const awaitedSchema = z.object({
  message: z.string().describe('The name to pass to boxxy_item_send.'),
  schema: z
    .record(z.string(), z.unknown())
    .nullable()
    .describe(
      "The JSON Schema of the value boxxy_item_send takes for the message; null when the item's version holds no such message, such as when the server no longer keeps that version.",
    ),
  report: watchedReportSchema
    .nullable()
    .describe(
      "The item's newest report before the wait began, which may ask about another message than this one; null when it sent none.",
    ),
});

const whyOutputSchema = z.object({
  version: z.string(),
  flow: z.string(),
  trigger: countSchema.describe(
    'The record sequence of the fact that caused the stored evaluation.',
  ),
  reads: keysSchema.describe('The keys that evaluation read.'),
  verdict: verdictSchema,
  awaits: z.array(awaitedSchema).describe('The messages the flow waits on.'),
  wanted: z.array(wantedRunSchema),
});

const watchEventSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('waiting'),
    item: itemKeySchema,
    message: z.string().describe("The message's name in the flow's `receives`."),
    report: watchedReportSchema
      .nullable()
      .describe('The newest report the item sent before the wait began; null when it sent none.'),
  }),
  z.object({
    kind: z.literal('stopped'),
    item: itemKeySchema,
    message: z.string().describe("The message's name in the flow's `receives`."),
  }),
]);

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
        value: messageValueSchema.describe(
          'The value in the shape the schema from boxxy_item_why shows: pass an object as an object, never as a string of JSON.',
        ),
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

  why: buildProcedure('item.why')
    .errors({ item_not_found: declaredErrors.item_not_found })
    .input(z.object({ item: itemKeySchema }))
    .output(whyOutputSchema),

  watch: buildProcedure('item.watch')
    .meta(
      buildCLIDescription({
        description:
          'Prints a line for each live item that waits on a message, then a line each time a live item starts or stops waiting on one. It runs until you stop it with Ctrl-C.',
      }),
    )
    .input(
      z.object({
        awaiting: z.literal(true).describe('Watch the items that wait on a message.'),
      }),
    )
    .output(eventIterator(watchEventSchema)),
};
