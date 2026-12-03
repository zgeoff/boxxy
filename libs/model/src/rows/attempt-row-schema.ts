import { contentHashSchema } from '@boxxy/content-hash';
import { z } from 'zod';
import { closeOutSchema } from '../closeouts/close-out-schema.ts';
import type { MergeAnswer } from '../ports/types.ts';
import type { AttemptRow, SkipReason } from '../types.ts';
import { brandSchemas } from './brand-schemas.ts';
import { callerIdentitySchema } from './caller-identity-schema.ts';
import { refusalDetailSchema } from './refusal-detail-schema.ts';

const mergeAnswerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('merged'), mergeCommit: brandSchemas.commitSha }),
  z.object({ kind: z.literal('queued') }),
  z.object({ kind: z.literal('head-moved') }),
  z.object({ kind: z.literal('not-mergeable'), reason: z.string() }),
]) satisfies z.ZodType<MergeAnswer>;

export const skipReasonSchema: z.ZodType<SkipReason> = z.union([
  z.templateLiteral(['no-criteria-tagged:', z.string()]),
  z.templateLiteral(['check-passed:', z.string()]),
  z.templateLiteral(['design-mode:', z.enum(['agent', 'attended'])]),
  z.templateLiteral(['wait-skip:', z.string()]),
]);

const countSchema = z.number().int().nonnegative();
const instantOrNullSchema = brandSchemas.instant.nullable();
const fieldValuesSchema = z.record(z.string(), z.array(z.string()));

export const attemptRowSchema: z.ZodType<AttemptRow> = z.object({
  id: brandSchemas.attemptId,
  item: brandSchemas.itemId,
  phase: brandSchemas.phaseName,
  number: z.number().int().positive(),
  runner: brandSchemas.runnerId,
  recipeHash: brandSchemas.recipeHash,
  rulesVersion: brandSchemas.rulesVersion,
  pool: brandSchemas.poolName.nullable(),
  leaseGen: countSchema,
  spawnRequest: z.json().nullable(),
  spawnRequestHash: contentHashSchema.nullable(),
  state: z.enum([
    'starting',
    'running',
    'reconciling',
    'sleeping',
    'waking',
    'closing',
    'succeeded',
    'failed',
  ]),
  failure: z.string().nullable(),
  atcSession: brandSchemas.atcSessionId.nullable(),
  caller: callerIdentitySchema.nullable(),
  claimedAt: brandSchemas.instant,
  startedAt: instantOrNullSchema,
  endedAt: instantOrNullSchema,
  fields: fieldValuesSchema,
  mode: z.enum(['agent', 'attended']),
  round: z.number().int().positive(),
  input: z.json(),
  holdGen: z.number().int().positive(),
  closeOut: closeOutSchema.nullable(),
  closeOutHash: contentHashSchema.nullable(),
  closeOutFact: brandSchemas.factId.nullable(),
  closing: z
    .enum([
      'closed-out',
      'timed-out',
      'item-closed',
      'stalled',
      'skill-missing',
      'turn-ended',
      'usage-limit',
    ])
    .nullable(),
  closingAt: instantOrNullSchema,
  suspendRequestedAt: instantOrNullSchema,
  sleptAt: instantOrNullSchema,
  wakeRequestedAt: instantOrNullSchema,
  wokenAt: instantOrNullSchema,
  droppedAt: instantOrNullSchema,
  drops: countSchema,
  resumeTriedAt: instantOrNullSchema,
  resumeTries: countSchema,
  outcome: z
    .union([brandSchemas.outcomeName, z.enum(['lost', 'unsettleable', 'skipped'])])
    .nullable(),
  returnedOutcome: z.string().nullable(),
  refusal: refusalDetailSchema.nullable(),
  exitDetail: z.string().nullable(),
  strayedAt: instantOrNullSchema,
  sessionStoppedAt: instantOrNullSchema,
  sessionForgottenAt: instantOrNullSchema,
  worker: brandSchemas.workerKindName,
  actedAt: instantOrNullSchema,
  actedHead: brandSchemas.commitSha.nullable(),
  actedAnswer: mergeAnswerSchema.nullable(),
  readAt: instantOrNullSchema,
  waitReason: z.string().nullable(),
  skipReason: skipReasonSchema.nullable(),
});
