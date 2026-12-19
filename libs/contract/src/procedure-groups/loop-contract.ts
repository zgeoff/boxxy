import { usageSchema } from '@boxxy/model';
import { z } from 'zod';
import { declaredErrors } from '../declared-errors.ts';
import { buildProcedure } from '../procedure-builder/build-procedure.ts';
import {
  countSchema,
  fieldsSchema,
  itemKeySchema,
  keysSchema,
  verdictSchema,
} from './item-schema.ts';

const filesSchema = z
  .record(z.string(), z.string())
  .describe(
    "The deployment's files: each file's path to its text, with the entry at deployment.ts.",
  );

// The kit owns a fault's full shape; the contract reads its kind.
const faultSchema = z.looseObject({ kind: z.string() });
const versionSchema = z.string().describe('The hash of the version the files built.');
const historyEntrySchema = z.looseObject({ kind: z.string(), sequence: countSchema });

// The item as the store holds it and a flow reads it, so a test loads the pulled item unchanged.
const flowItemSchema = z.object({
  key: itemKeySchema,
  type: z.string().describe("The item's item type."),
  title: z.string(),
  body: z.string(),
  fields: fieldsSchema.describe("The item's fields, as they were filed or last edited."),
});

const historyOutputSchema = z.object({
  item: flowItemSchema,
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

const draftPutInputSchema = z.object({ files: filesSchema });

const draftSchema = z.object({
  draft: z.string(),
  version: versionSchema,
  expiresAt: z.iso.datetime({ offset: true }),
});

const draftListOutputSchema = z.object({
  drafts: z.array(draftSchema).describe("The caller's own drafts that have not expired."),
});

const draftIDSchema = z.string().min(1).describe("The draft's id, as `draft put` gave it.");

const tryFormsMessage =
  'Pass draft with either type, title and fields, and body if you like, to file a new item, or from and at to copy a past item. Pass no parameter from the other form.';

// One object with every parameter at its top level, because a model's tool client reads only the
// top-level properties and the Anthropic API refuses a top-level anyOf. The form check runs even
// when a field fails, so the error for a mixed input always names both forms.
const tryFileParametersSchema = z.strictObject({
  draft: draftIDSchema,
  type: z
    .string()
    .min(1)
    .optional()
    .describe('For a new item, required: the item type to file on the draft, such as `bug`.'),
  title: z
    .string()
    .min(1)
    .optional()
    .describe("For a new item, required: the item's title, such as 'Retry the upload'."),
  body: z
    .string()
    .optional()
    .describe(
      "For a new item, optional: the item's text, which the item's flow reads as its body, such as 'Logins loop after a password reset.'. It never goes in fields: fields with a body key are refused. Omit it to file the item with no text.",
    ),
  fields: fieldsSchema
    .optional()
    .describe(
      'For a new item, required: the item\'s fields, as its item type\'s schema takes them, such as `{"repo":"widgets"}`.',
    ),
  from: itemKeySchema
    .optional()
    .describe('For a copy, required: the key of the past item to copy, such as `bug/login-loop`.'),
  at: z
    .string()
    .min(1)
    .optional()
    .describe(
      'For a copy, required: the key whose first attempt the copy starts before, such as `build/1`.',
    ),
});

const tryFileInputSchema = tryFileParametersSchema
  .superRefine(
    (input, ctx) => {
      if (pickTryForm(input) === null) {
        ctx.addIssue({ code: 'custom', message: tryFormsMessage });
      }
    },
    { when: (payload) => typeof payload.value === 'object' && payload.value !== null },
  )
  .transform((input, ctx) => {
    const form = pickTryForm(input);

    if (form === null) {
      ctx.addIssue({ code: 'custom', message: tryFormsMessage });

      return z.NEVER;
    }

    return form;
  });

const tryFiledSchema = z.object({
  try: z.string().describe('Unique per try, so one draft can try one item twice.'),
  item: itemKeySchema.describe("The try item's key, which holds the try's id."),
});

const runResultSchema = z.object({
  input: z
    .unknown()
    .describe(
      'The step input the flow passed the attempt. A step that reads live data can get another input in a try than in the past run.',
    ),
  outcome: z
    .string()
    .describe(
      'The outcome the attempt settled with, or how it ended without one: failed, timed-out or cancelled.',
    ),
  usage: usageSchema,
  minutes: z
    .number()
    .describe(
      'The minutes from the start to the settle, or from the claim for an attempt that never started.',
    ),
});

const runKeySchema = z.string().describe('The key of a run the try item settled.');

const comparedRunSchema = z.object({
  key: runKeySchema,
  past: runResultSchema.describe("The past item's newest settled attempt under the key."),
  valueDiff: keysSchema.describe(
    'The paths where the two outcomes\' values differ, such as `pullRequest.head`, with the empty name or a name that holds a dot, a bracket or a quote in brackets, such as `["a.b"]`; an empty path is the whole value.',
  ),
});

const tryGetOutputSchema = z.object({
  filed: z.object({
    try: z.string(),
    item: itemKeySchema.describe("The try item's key."),
    version: versionSchema.describe("The hash of the draft's version the try item runs on."),
    from: itemKeySchema.nullable().describe('The past item the try copies, or null.'),
    at: z.string().nullable().describe('The key whose first claim the copy cuts at, or null.'),
  }),
  state: z.object({
    live: z.boolean().describe('True until the try item ends.'),
    verdict: verdictSchema.nullable().describe("The try item's stored verdict; null before it."),
  }),
  settled: z
    .array(z.object({ key: runKeySchema, ...runResultSchema.shape }))
    .describe("The try item's newest settled attempt under each key, in the order they settled."),
  compared: z
    .array(comparedRunSchema)
    .describe('For each settled key that the past item settled too, the past run beside it.'),
});

const versionsPutInputSchema = z.object({
  commit: z.string().min(1).describe('The deployment commit the files come from.'),
  files: filesSchema,
});

const bindingSchema = z.object({
  flow: z.string().describe('The flow that binds the report or the fact.'),
  report: z.string().describe("The report's name, or a fact type such as item.held."),
  reporter: z.string().describe("The reporter's name."),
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
        bindings: z
          .array(bindingSchema)
          .describe('Every report and fact binding of every flow, with its reporter.'),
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
      .errors({
        build_failed: declaredErrors.build_failed,
        draft_refused: declaredErrors.draft_refused,
      })
      .input(planInputSchema)
      .output(planOutputSchema),
  },

  draft: {
    put: buildProcedure('draft.put')
      .errors({
        draft_refused: declaredErrors.draft_refused,
        draft_limit_reached: declaredErrors.draft_limit_reached,
      })
      .input(draftPutInputSchema)
      .output(draftSchema),

    list: buildProcedure('draft.list').input(z.object({})).output(draftListOutputSchema),
  },

  try: {
    file: buildProcedure('try.file')
      .errors({
        draft_not_found: declaredErrors.draft_not_found,
        item_not_found: declaredErrors.item_not_found,
        fields_refused: declaredErrors.fields_refused,
        try_key_not_wanted: declaredErrors.try_key_not_wanted,
        try_key_continues: declaredErrors.try_key_continues,
      })
      .input(tryFileInputSchema)
      .output(tryFiledSchema),

    get: buildProcedure('try.get')
      .errors({ item_not_found: declaredErrors.item_not_found })
      .input(z.object({ try: z.string().min(1).describe("The try's id, as `try` gave it.") }))
      .output(tryGetOutputSchema),
  },

  versions: {
    put: buildProcedure('versions.put')
      .errors({ version_refused: declaredErrors.version_refused })
      .input(versionsPutInputSchema)
      .output(z.object({ hash: versionSchema, manifest: manifestSchema })),
  },
};

function pickTryForm(input: z.output<typeof tryFileParametersSchema>) {
  const hasFresh = ['type', 'title', 'body', 'fields'].some((key) => key in input);
  const hasCopy = ['from', 'at'].some((key) => key in input);

  if (
    !hasCopy &&
    input.type !== undefined &&
    input.title !== undefined &&
    input.fields !== undefined
  ) {
    return {
      form: 'fresh' as const,
      draft: input.draft,
      type: input.type,
      title: input.title,
      body: input.body,
      fields: input.fields,
    };
  }

  if (!hasFresh && input.from !== undefined && input.at !== undefined) {
    return { form: 'copy' as const, draft: input.draft, from: input.from, at: input.at };
  }

  return null;
}
