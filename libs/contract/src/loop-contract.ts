import { z } from 'zod';
import { buildProcedure } from './build-procedure.ts';
import { declaredErrors } from './declared-errors.ts';
import {
  countSchema,
  fieldsSchema,
  itemKeySchema,
  itemSchema,
  keysSchema,
  verdictSchema,
} from './item-schema.ts';

const filesSchema = z
  .record(z.string(), z.string())
  .describe("The deployment's files: path to text.");

// The kit owns a fault's full shape; the contract reads its kind.
const faultSchema = z.looseObject({ kind: z.string() });
const versionSchema = z.string().describe('The hash of the version the files built.');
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

const versionsPutInputSchema = z.object({
  commit: z.string().min(1).describe('The deployment commit the files come from.'),
  files: filesSchema,
});

// The kit owns the manifest's shape.
const manifestSchema = z.looseObject({});
const itemInputSchema = z.object({ item: itemKeySchema });

// The commands of the deployment loop: build and check locally, then plan, draft and try on the
// server. `item.why` sits with the item calls.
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

  deployment: {
    plan: buildProcedure('deployment.plan')
      .errors({ build_failed: declaredErrors.build_failed })
      .input(planInputSchema)
      .output(planOutputSchema),
  },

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

  versions: {
    put: buildProcedure('versions.put')
      .errors({ version_refused: declaredErrors.version_refused })
      .input(versionsPutInputSchema)
      .output(z.object({ hash: versionSchema, manifest: manifestSchema })),
  },
};
