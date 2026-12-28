import { itemEditedSchema, returnReasonSchema } from '@boxxy/model';
import { eventIterator } from '@orpc/contract';
import { z } from 'zod';
import { declaredErrors } from '../declared-errors.ts';
import { buildCLIDescription } from '../procedure-builder/build-cli-description.ts';
import { buildProcedure } from '../procedure-builder/build-procedure.ts';
import {
  bodyInputSchema,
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

const itemWithResultSchema = itemSchema.extend({
  result: z
    .object({
      reason: z.string().describe('Why the item ended, such as `merged`.'),
      value: z
        .unknown()
        .describe('The value the flow ended with, as the flow gave it; null when it gave none.'),
    })
    .nullable()
    .optional()
    .describe(
      'What an ended item ended with; null for a live item. Present only when the call passed `result`.',
    ),
});

const itemSummarySchema = itemSchema.omit({ body: true, fields: true });
const limitSchema = z.object({ name: z.string(), max: countSchema, held: countSchema });

const wantedRunSchema = z.object({
  key: z.string(),
  state: z.enum(['wanted', 'going', 'used-up']),
  pool: z.string().nullable().describe('The pool that takes the run; null when no pool takes it.'),
  ahead: countSchema
    .nullable()
    .describe(
      "How many fresh runs in the run's pool rank ahead of it and fit under the limits; null when the run is going or used up, or has no pool.",
    ),
  limits: z
    .array(limitSchema)
    .describe('Each full limit that counts the run while it waits; empty otherwise.'),
  returned: returnReasonSchema
    .nullable()
    .describe(
      "The reason of the run's newest return since its latest retry, such as `not-now`; null when it has none, or when the store recorded no reason for it.",
    ),
  returnedDetail: z
    .string()
    .nullable()
    .describe(
      "The worker's own words for that return, such as `usage limit: resets 5pm`; null when the worker gave none.",
    ),
  pausedUntil: z.iso
    .datetime({ offset: true })
    .nullable()
    .describe(
      "When the pause of the run's pool ends at the latest, while the pool is paused after a worker answered `not-now` to any run in it; the pause ends sooner when another attempt from the pool settles. Null when the pool is not paused, or the run is not waiting.",
    ),
});

const whyFaultSchema = z.object({
  kind: z.string().describe('The kind of fault, such as `timed-out` or `threw`.'),
  message: z.string().describe('What went wrong, such as `the route passed the 100 ms limit`.'),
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
  faults: z
    .array(whyFaultSchema)
    .describe('Each fault of that evaluation, which holds the item with `flow fault`.'),
});

const itemTypeSchema = z.object({
  name: z.string().describe('The name to pass to boxxy_item_file as type.'),
  flow: z
    .string()
    .nullable()
    .describe(
      "The flow the item type runs; null when the item type's route picks a flow for each item.",
    ),
  fields: z
    .record(z.string(), z.unknown())
    .describe('The JSON Schema of the fields boxxy_item_file takes for the item type.'),
});

const itemTypesOutputSchema = z.object({
  version: z.string().describe("The live version's hash."),
  types: z.array(itemTypeSchema),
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
  z.object({
    kind: z.literal('ended'),
    item: itemKeySchema,
    type: z.string().describe("The item's item type."),
    reason: z.string().describe('Why the item ended, such as `merged`.'),
    sequence: countSchema.describe(
      "The record sequence of the item's end. Keep the last one you handled and pass it as `since` to start again where you stopped.",
    ),
  }),
]);

const watchInputSchema = z
  .object({
    awaiting: z.literal(true).optional().describe('Watch the items that wait on a message.'),
    ended: z.literal(true).optional().describe('Watch the items that end.'),
    since: countSchema
      .min(0)
      .optional()
      .describe(
        'With `ended`: first send each ending after this record sequence, then each new one. Without it, only new endings.',
      ),
  })
  .superRefine((input, context) => {
    if ((input.awaiting === true) === (input.ended === true)) {
      context.addIssue({
        code: 'custom',
        message: 'Set exactly one of `awaiting` and `ended`.',
      });
    }

    if (input.since !== undefined && input.ended !== true) {
      context.addIssue({
        code: 'custom',
        path: ['since'],
        message: '`since` goes with `ended`.',
      });
    }
  });

export const itemContract = {
  file: buildProcedure('item.file')
    .errors({
      fields_refused: declaredErrors.fields_refused,
      item_type_unknown: declaredErrors.item_type_unknown,
    })
    .input(
      z.object({
        type: z.string().min(1).describe('The item type to file, as boxxy_item_types lists it.'),
        key: z.string().min(1).describe("The caller's stable key: a repeat files nothing."),
        title: z.string().min(1),
        body: bodyInputSchema,
        fields: fieldsSchema.describe(
          "The fields the item type's schema parses. The item's text goes in body, never here.",
        ),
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
    .input(
      z.object({
        item: itemKeySchema,
        result: z
          .boolean()
          .optional()
          .describe(
            'True to add `result`, what the item ended with. It can be large, so ask for it only when you need it.',
          ),
      }),
    )
    .output(itemWithResultSchema),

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
        body: bodyInputSchema,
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

  types: buildProcedure('item.types').input(z.object({})).output(itemTypesOutputSchema),

  watch: buildProcedure('item.watch')
    .meta(
      buildCLIDescription({
        description:
          'With --awaiting, prints a line for each live item that waits on a message, then a line each time a live item starts or stops waiting on one. With --ended, prints a line for each item that ends, with its item type, its end reason and the record sequence of its end; add --since N to first print each ending after sequence N, then the new ones. Read what an item ended with through item get --result. It runs until you stop it with Ctrl-C.',
      }),
    )
    .input(watchInputSchema)
    .output(eventIterator(watchEventSchema)),
};
