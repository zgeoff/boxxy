import { z } from 'zod';
import { anyValueSchema } from './any-value-schema.ts';
import { buildEnvelopeSchema } from './build-envelope-schema.ts';
import { ranWithSchema } from './ran-with-schema.ts';
import { attemptRefSchema, runRefSchema } from './run-ref-schema.ts';
import { settledSchema } from './settled-schema.ts';
import { stringRecordSchema } from './string-record-schema.ts';
import { usageSchema } from './usage-schema.ts';

const filedByPersonSchema = z
  .object({
    by: z.literal('person').describe('A person filed the item.'),
    who: z.string().describe('The person who filed the item.'),
  })
  .readonly();

const filedBySourceSchema = z
  .object({
    by: z.literal('source').describe('A source filed the item.'),
    source: z.string().describe('The name of the source that filed the item.'),
  })
  .readonly();

const filedByFlowSchema = z
  .object({
    by: z.literal('flow').describe("Another item's flow filed the item."),
    parent: z.string().describe('The key of the item whose flow filed this one.'),
    trigger: z
      .number()
      .describe(
        "The record sequence of the fact that caused the parent's evaluation, as on `run.wanted`.",
      ),
  })
  .readonly();

const filedBySchema = z.discriminatedUnion('by', [
  filedByPersonSchema,
  filedBySourceSchema,
  filedByFlowSchema,
]);

export const itemFiledSchema = buildEnvelopeSchema('item.filed')
  .extend({
    itemType: z.string().describe("The item's item type."),
    flow: z.string().describe("The flow the item type's route picked for the item."),
    filedBy: filedBySchema.describe(
      'Who filed the item: a person, a source by name, or a flow of another item.',
    ),
    runsOn: z
      .enum(['live', 'draft'])
      .describe(
        'What the item runs on, set here and never changed: the live version, or one pinned version.',
      ),
    copyOf: z.string().nullable().describe('The item a try item copies, or null.'),
  })
  .readonly()
  .describe('An item was filed.');

export type ItemFiled = z.output<typeof itemFiledSchema>;

export const itemEditedSchema = buildEnvelopeSchema('item.edited')
  .extend({
    changed: z
      .array(z.enum(['title', 'body', 'fields']))
      .readonly()
      .describe('The parts of the item the edit changed.'),
  })
  .readonly()
  .describe("An item's title, body or fields changed.");

export type ItemEdited = z.output<typeof itemEditedSchema>;

export const itemHeldSchema = buildEnvelopeSchema('item.held')
  .extend({
    reason: z.string().describe('Why the item holds.'),
    key: z
      .string()
      .nullable()
      .describe("The run the hold names, when one run's spent attempts caused it; null otherwise."),
  })
  .readonly()
  .describe('An item held.');

export type ItemHeld = z.output<typeof itemHeldSchema>;

export const itemEndedSchema = buildEnvelopeSchema('item.ended')
  .extend({
    reason: z.string().describe('Why the item ended.'),
    value: anyValueSchema.describe('The value the flow ended with, or null.'),
  })
  .readonly()
  .describe('An item ended.');

export type ItemEnded = z.output<typeof itemEndedSchema>;

const readSchema = z
  .object({
    key: z.string().describe('A key the evaluation read.'),
    fact: z
      .number()
      .nullable()
      .describe(
        'The record sequence of the fact that gave the key its result, or null for a key with none.',
      ),
  })
  .readonly();

export const runWantedSchema = buildEnvelopeSchema('run.wanted')
  .extend({
    run: runRefSchema.describe('The run the evaluation asked for.'),
    trigger: z
      .number()
      .describe(
        'The record sequence of the fact that caused the evaluation: `item.filed`, `item.edited`, a fact of an attempt, `item.ended` of an item this one filed, `message.received`, `run.retried` or `version.loaded`.',
      ),
    reads: z
      .array(readSchema)
      .readonly()
      .describe('Every key that evaluation read. With `trigger`, it answers why the run exists.'),
  })
  .readonly()
  .describe("An evaluation asked for a run that the item's stored evaluation did not hold.");

export type RunWanted = z.output<typeof runWantedSchema>;

export const runCancelledSchema = buildEnvelopeSchema('run.cancelled')
  .extend({
    run: runRefSchema.describe('The run that was cancelled.'),
    by: z
      .enum(['flow', 'item-ended', 'person', 'draft-expired'])
      .describe(
        "Who cancelled the run: the item's flow, the item's end, a person, or the expiry of the draft a try item runs on.",
      ),
  })
  .readonly()
  .describe('A run was cancelled.');

export type RunCancelled = z.output<typeof runCancelledSchema>;

export const attemptClaimedSchema = buildEnvelopeSchema('attempt.claimed')
  .extend({
    attempt: attemptRefSchema.describe('The attempt the claim started.'),
    with: ranWithSchema.describe('Everything that decides how the attempt behaves.'),
    seats: z.array(z.string()).readonly().describe('The limits the attempt took a seat in.'),
    pool: z.string().describe('The pool the attempt came from.'),
  })
  .readonly()
  .describe('A worker claimed a waiting run, and an attempt began.');

export type AttemptClaimed = z.output<typeof attemptClaimedSchema>;

export const returnReasonSchema = z
  .enum(['not-now', 'lost'])
  .describe(
    'Why the attempt ended through no fault of the work: `not-now` when the worker said its host or account can run nothing now, or `lost` when the worker lost the attempt.',
  );

export type ReturnReason = z.output<typeof returnReasonSchema>;

export const attemptReturnedSchema = buildEnvelopeSchema('attempt.returned')
  .extend({
    attempt: attemptRefSchema.describe('The attempt that ended.'),
    reason: returnReasonSchema,
    detail: z
      .string()
      .nullable()
      .describe("The worker's own words for a `not-now` return; null for a lost attempt."),
    usage: usageSchema
      .nullable()
      .describe('What the attempt spent before it ended; null when it never started.'),
  })
  .readonly()
  .describe(
    "The attempt ended through no fault of the work, and the run waits again. The attempt keeps its number, and spends none of the recipe's attempts.",
  );

export type AttemptReturned = z.output<typeof attemptReturnedSchema>;

export const attemptStartedSchema = buildEnvelopeSchema('attempt.started')
  .extend({
    attempt: attemptRefSchema.describe('The attempt that started.'),
    recorded: stringRecordSchema
      .readonly()
      .describe(
        'The bag of text the worker recorded at the start, as dispatch defines it. The core reads none of it.',
      ),
  })
  .readonly()
  .describe('The worker started the attempt.');

export type AttemptStarted = z.output<typeof attemptStartedSchema>;

export const attemptSettledSchema = buildEnvelopeSchema('attempt.settled')
  .extend({
    attempt: attemptRefSchema.describe('The attempt that settled.'),
    how: settledSchema.describe('How the attempt ended.'),
    value: anyValueSchema.describe("The outcome's value, for `done`; null for every other end."),
    usage: usageSchema.describe('What the attempt spent.'),
    touched: z
      .array(z.string())
      .readonly()
      .describe(
        "Entity ids of the outside things the attempt read or changed, as `<system>:<type>:<id>` with the outside system's own id, such as `github:pull_request:2214790315` for a pull request; empty when the worker can't tell.",
      ),
  })
  .refine((fact) => fact.how.kind === 'done' || fact.value === null, {
    error: 'Give a null value for every end but done.',
    path: ['value'],
  })
  .readonly()
  .describe('An attempt ended: done with an outcome, failed, timed out or cancelled.');

export type AttemptSettled = z.output<typeof attemptSettledSchema>;

export const reportSentSchema = buildEnvelopeSchema('report.sent')
  .extend({
    key: z.string().describe('The key the flow sent the report under.'),
    report: z.string().describe("The report's name in the flow."),
    value: anyValueSchema.describe("The report's value, whole."),
    reporter: z.string().describe('The reporter the flow binds the report to.'),
  })
  .readonly()
  .describe('A flow sent a report.');

export type ReportSent = z.output<typeof reportSentSchema>;

export const messageReceivedSchema = buildEnvelopeSchema('message.received')
  .extend({
    name: z.string().describe("The message's name, which the item's flow awaits."),
    by: z.string().describe('The caller who sent the message.'),
    value: anyValueSchema.describe("The message's value, whole."),
  })
  .readonly()
  .describe('A caller sent the item a message.');

export type MessageReceived = z.output<typeof messageReceivedSchema>;

export const runRetriedSchema = buildEnvelopeSchema('run.retried')
  .extend({
    key: z.string().describe('The used-up key the person reopened.'),
    by: z.string().describe('The person who reopened the key.'),
  })
  .readonly()
  .describe('A person reopened a used-up key with a fresh budget of attempts.');

export type RunRetried = z.output<typeof runRetriedSchema>;

const sortKeyPartSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

export const decisionRecordedSchema = buildEnvelopeSchema('decision.recorded')
  .extend({
    attempt: attemptRefSchema.describe('The attempt the claim picked.'),
    pool: z.string().describe('The pool the claim picked the run from.'),
    waiting: z.number().describe('The runs in the pool at the pick.'),
    sortKey: z.array(sortKeyPartSchema).readonly().describe("The pool's order for this run."),
  })
  .readonly()
  .describe('Why the claim picked this run over the others that waited.');

export type DecisionRecorded = z.output<typeof decisionRecordedSchema>;

export const versionLoadedSchema = buildEnvelopeSchema('version.loaded')
  .extend({
    commit: z
      .string()
      .nullable()
      .describe(
        'The commit the version was built from; null for a draft built from an uncommitted working tree.',
      ),
    loadedAs: z
      .enum(['live', 'draft'])
      .describe('Whether the version loaded as the live version or as a draft.'),
    recipes: stringRecordSchema
      .readonly()
      .describe(
        'The name and hash of every recipe in the version, so a consumer can tell which recipes changed.',
      ),
  })
  .readonly()
  .describe('The server loaded a deployment version.');

export type VersionLoaded = z.output<typeof versionLoadedSchema>;

export const draftPutSchema = buildEnvelopeSchema('draft.put')
  .extend({
    owner: z.string().describe('Who put the draft.'),
    expiresAt: z.string().describe('When the draft expires.'),
  })
  .readonly()
  .describe('A draft version was put.');

export type DraftPut = z.output<typeof draftPutSchema>;

export const draftExpiredSchema = buildEnvelopeSchema('draft.expired')
  .readonly()
  .describe('A draft version expired.');

export type DraftExpired = z.output<typeof draftExpiredSchema>;

export const callRefusedSchema = buildEnvelopeSchema('call.refused')
  .extend({
    name: z.string().describe("The contract's procedure, such as `item.send`."),
    caller: z.string().nullable().describe('The caller, or null when no middleware named one.'),
    target: z
      .object({
        item: z.string().exactOptional().describe('The item the call named.'),
        itemType: z.string().exactOptional().describe('The item type the call named.'),
        run: z.string().exactOptional().describe('The run the call named.'),
      })
      .readonly()
      .describe('What the call named.'),
    reason: z.string().describe('Why the middleware refused the call.'),
  })
  .readonly()
  .describe(
    "The server install's middleware refused a call. Nothing else the call asked for happened.",
  );

export type CallRefused = z.output<typeof callRefusedSchema>;

export const factSchema = z
  .discriminatedUnion('type', [
    itemFiledSchema,
    itemEditedSchema,
    itemHeldSchema,
    itemEndedSchema,
    runWantedSchema,
    runCancelledSchema,
    attemptClaimedSchema,
    attemptReturnedSchema,
    attemptStartedSchema,
    attemptSettledSchema,
    reportSentSchema,
    messageReceivedSchema,
    runRetriedSchema,
    decisionRecordedSchema,
    versionLoadedSchema,
    draftPutSchema,
    draftExpiredSchema,
    callRefusedSchema,
  ])
  .describe(
    "One entry in boxxy's record: one thing that happened to an item, a run, an attempt or a deployment version.",
  );

export type Fact = z.output<typeof factSchema>;
