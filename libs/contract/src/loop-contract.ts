import { z } from 'zod';
import { buildProcedure } from './build-procedure.ts';
import { declaredErrors } from './declared-errors.ts';
import { fieldsSchema, itemKeySchema, itemSchema } from './item-schema.ts';

const filesSchema = z
  .record(z.string(), z.string())
  .describe("The deployment's files: path to text.");

// The engine and the kit own a verdict's and a fault's full shape; the contract reads their kind.
const verdictSchema = z.looseObject({ kind: z.string() });
const faultSchema = z.looseObject({ kind: z.string() });
const versionSchema = z.string().describe('The hash of the version the files built.');
const keysSchema = z.array(z.string());
const countSchema = z.number().int();
const historyEntrySchema = z.looseObject({ kind: z.string(), sequence: countSchema });

const historyOutputSchema = z.object({
  item: itemSchema,
  entries: z
    .array(historyEntrySchema)
    .describe("The item's history entries with their values, in sequence order."),
});

const planInputSchema = z.object({
  files: filesSchema,
  sample: countSchema
    .nonnegative()
    .describe('How many ended items to evaluate beside every open one.'),
});

const wantedChangeSchema = z.object({ before: keysSchema, after: keysSchema });
const itemRunSchema = z.object({ item: z.string(), key: z.string() });
const changedItemSchema = z.object({ item: z.string(), wanted: wantedChangeSchema });

const verdictChangeSchema = z.object({
  item: z.string(),
  before: verdictSchema,
  after: verdictSchema,
});

const changedInputSchema = itemRunSchema.extend({ paths: keysSchema });
const itemFaultSchema = z.object({ item: z.string(), fault: faultSchema });

const planOutputSchema = z.object({
  version: versionSchema,
  evaluated: z.object({ open: countSchema, ended: countSchema }),
  changed: z.array(changedItemSchema),
  verdicts: z.array(verdictChangeSchema),
  unread: z.array(itemRunSchema),
  inputs: z.array(changedInputSchema),
  faults: z.array(itemFaultSchema),
});

const draftPutInputSchema = z.object({
  files: filesSchema,
  baseCommit: z.string().min(1).describe('The commit the working tree is based on.'),
});

const draftPutOutputSchema = z.object({
  draft: z.string(),
  version: versionSchema,
  expiresAt: z.iso.datetime({ offset: true }),
});

const draftIDSchema = z.string().min(1).describe("The draft's id, as `draft put` gave it.");

const tryFreshSchema = z.object({
  draft: draftIDSchema,
  type: z.string().min(1).describe('The item type to file on the draft.'),
  title: z.string().min(1),
  body: z.string().optional(),
  fields: fieldsSchema,
});

const tryCopySchema = z.object({
  draft: draftIDSchema,
  from: itemKeySchema.describe('The past item to copy.'),
  at: z.string().min(1).describe('The key whose first attempt the copy starts before.'),
});

const tryFiledSchema = z.object({
  try: z.string().describe('Unique per try, so one draft can try one item twice.'),
  item: itemKeySchema.describe("The try item's key, which holds the try's id."),
});

const limitSchema = z.object({ name: z.string(), max: countSchema, held: countSchema });

const wantedRunSchema = z.object({
  key: z.string(),
  state: z.enum(['wanted', 'going', 'used-up']),
  pool: z.string().nullable(),
  ahead: countSchema.nullable(),
  limits: z.array(limitSchema),
});

const whyOutputSchema = z.object({
  version: z.string(),
  flow: z.string(),
  trigger: countSchema.describe(
    'The record sequence of the fact that caused the stored evaluation.',
  ),
  reads: keysSchema.describe('The keys that evaluation read.'),
  verdict: verdictSchema,
  awaits: keysSchema.describe('The messages the flow waits on.'),
  wanted: z.array(wantedRunSchema),
});

const versionsPutInputSchema = z.object({
  commit: z.string().min(1).describe('The deployment commit the files come from.'),
  files: filesSchema,
});

// The kit owns the manifest's shape.
const manifestSchema = z.looseObject({});
const itemInputSchema = z.object({ item: itemKeySchema });

// The commands of the deployment loop: build and check locally, then plan, draft and try on the
// server.
export const loopContract = {
  build: buildProcedure('build')
    .errors({ build_failed: declaredErrors.build_failed })
    .input(z.object({}))
    .output(z.object({ version: versionSchema })),

  check: buildProcedure('check')
    .input(z.object({}))
    .output(
      z.object({
        version: versionSchema.nullable(),
        faults: z.array(faultSchema).describe('Every fault of the build and the check.'),
      }),
    ),

  history: {
    pull: buildProcedure('history.pull')
      .errors({ item_not_found: declaredErrors.item_not_found })
      .input(itemInputSchema)
      .output(historyOutputSchema),
  },

  plan: buildProcedure('plan')
    .errors({ build_failed: declaredErrors.build_failed })
    .input(planInputSchema)
    .output(planOutputSchema),

  draft: {
    put: buildProcedure('draft.put')
      .errors({ draft_refused: declaredErrors.draft_refused })
      .input(draftPutInputSchema)
      .output(draftPutOutputSchema),
  },

  try: {
    file: buildProcedure('try.file')
      .errors({
        draft_not_found: declaredErrors.draft_not_found,
        item_not_found: declaredErrors.item_not_found,
        fields_refused: declaredErrors.fields_refused,
        try_key_not_wanted: declaredErrors.try_key_not_wanted,
      })
      .input(z.union([tryFreshSchema, tryCopySchema]))
      .output(tryFiledSchema),
  },

  why: buildProcedure('why')
    .errors({ item_not_found: declaredErrors.item_not_found })
    .input(itemInputSchema)
    .output(whyOutputSchema),

  versions: {
    put: buildProcedure('versions.put')
      .errors({ version_refused: declaredErrors.version_refused })
      .input(versionsPutInputSchema)
      .output(z.object({ hash: versionSchema, manifest: manifestSchema })),
  },
};
