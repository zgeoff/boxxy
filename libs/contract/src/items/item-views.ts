import {
  attemptSummarySchema,
  brandSchemas,
  callerIdentitySchema,
  criterionSchema,
  itemStructureSchema,
} from '@boxxy/model';
import { z } from 'zod';

// A time on the wire: an ISO 8601 string in UTC.
const isoTime = z.iso.datetime();
const isoTimeOrNull = isoTime.nullable();

const itemStates = [
  'held',
  'idea',
  'ready',
  'running',
  'blocked',
  'waiting',
  'done',
  'archived',
] as const;

const itemGetIncludes = [
  'outcome',
  'body',
  'acceptance',
  'notes',
  'evidence',
  'revisions',
  'relations',
  'attempts',
  'session',
  'record',
] as const;

const itemListIncludes = ['outcome', 'acceptance', 'record'] as const;

export type ItemGetInclude = (typeof itemGetIncludes)[number];

export type ItemListInclude = (typeof itemListIncludes)[number];

const itemGetIncludeInput = z
  .array(z.enum(itemGetIncludes))
  .max(itemGetIncludes.length)
  .refine(isDistinct, { message: 'include names must be distinct' })
  .optional()
  .describe(
    'The larger parts to add to the short view: outcome, body, acceptance, notes, evidence, revisions, relations, attempts (all of them, not the latest 3), session (the session, runner, pool and mode of each attempt) and record (the structured state and position of the item, and every attempt in full, oldest first).',
  );

const itemListIncludeInput = z
  .array(z.enum(itemListIncludes))
  .max(itemListIncludes.length)
  .refine(isDistinct, { message: 'include names must be distinct' })
  .optional()
  .describe(
    'The larger parts to add to each row: outcome, acceptance and record (the structured state and position of the item).',
  );

// One item as one line of facts, which `item_list` returns for each item.
const itemRowView = z.object({
  ref: z.string(),
  id: z.string(),
  title: z.string(),
  kind: z.string(),
  repo: z.string(),
  state: z.enum(itemStates),
  reason: z.string().nullable(),
  position: z.string().describe('Where the item stands, such as "build, round 1".'),
  filedAt: isoTime,
});

// The stored state of an item, with every time as an ISO string.
const itemRecordView = itemStructureSchema.extend({
  closedAt: isoTimeOrNull,
  keptSession: z
    .object({
      atcSession: brandSchemas.atcSessionId,
      target: z.string(),
      attempt: brandSchemas.attemptId,
      keptAt: isoTime,
      caller: callerIdentitySchema.nullable(),
    })
    .nullable(),
});

const attemptRecordView = attemptSummarySchema.extend({
  claimedAt: isoTime,
  startedAt: isoTimeOrNull,
  endedAt: isoTimeOrNull,
});

const itemListRowView = itemRowView.extend({
  outcome: z.string().optional(),
  acceptance: z.array(criterionSchema).optional(),
  record: itemRecordView.optional(),
});

const itemGetItemView = itemListRowView.omit({ record: true }).extend({
  body: z.string().optional(),
  labels: z.array(z.string()),
  closedAt: isoTimeOrNull,
  latestNote: z
    .object({ at: isoTime, text: z.string() })
    .nullable()
    .describe(
      'The newest note, cut to 200 characters, while the item is held, waiting or blocked. Null otherwise.',
    ),
});

const count = z.number().int().nonnegative();

const transcriptView = z
  .object({
    state: z.enum(['saved', 'missing']),
    bytes: count.nullable(),
    rows: count.nullable(),
    savedAt: isoTimeOrNull,
  })
  .nullable()
  .describe(
    "The transcript saved when boxxy forgot the attempt's session: its state, the gzipped size, its message count and when it was saved. Read it with attempt_transcript. Null until boxxy forgets the session.",
  );

const attemptView = z.object({
  id: z.string(),
  phase: z.string(),
  number: z.number().int(),
  state: z.string(),
  failure: z.string().nullable(),
  refusal: z.string().nullable().describe('One line: "<code> (<problem>): <message>".'),
  exitDetail: z
    .string()
    .nullable()
    .describe("The agent host's last word on why the session ended, such as `killed`."),
  outcome: z.string().nullable(),
  claimedAt: isoTime,
  startedAt: isoTimeOrNull,
  endedAt: isoTimeOrNull,
  atcSession: z.string().nullable().optional(),
  runner: z.string().optional(),
  pool: z.string().nullable().optional(),
  mode: z.enum(['agent', 'attended']).optional(),
  transcript: transcriptView,
});

const pullRequestView = z.object({
  url: z.string(),
  state: z.enum(['open', 'closed', 'merged']),
});

const pullRequestFullView = pullRequestView.extend({
  repo: z.string(),
  number: z.number().int(),
  attempt: z.string(),
  githubId: z.number().int(),
  mergedAt: isoTimeOrNull,
  mergeCommit: z.string().nullable(),
  checkedAt: isoTime,
});

const noteView = z.object({
  item: z.string(),
  seq: z.number().int(),
  text: z.string(),
  by: z.string(),
  at: isoTime,
});

const relationView = z.object({
  source: z.string(),
  target: z.string(),
  type: z.string(),
  addedBy: z.string(),
  addedAt: isoTime,
  removedAt: isoTimeOrNull,
});

const evidenceView = z.object({
  factId: z.string(),
  attempt: z.string(),
  kind: z.string(),
  ref: z.string(),
  observed: z.string().nullable(),
  source: z.string(),
  at: isoTime,
  head: z.string().nullable(),
});

const revisionView = z.object({
  seq: z.number().int(),
  at: isoTime,
  actor: z.string(),
  changed: z.array(z.string()),
});

const recordAttemptView = attemptRecordView.extend({ transcript: transcriptView });

const itemGetOutput = z.object({
  item: itemGetItemView,
  attempts: z.array(attemptView),
  pullRequests: z.array(z.union([pullRequestFullView, pullRequestView])),
  notes: z.array(noteView).optional(),
  relations: z.array(relationView).optional(),
  evidence: z.array(evidenceView).optional(),
  revisions: z.array(revisionView).optional(),
  record: itemRecordView.extend({ attempts: z.array(recordAttemptView) }).optional(),
  more: z
    .object({
      acceptance: count.optional(),
      notes: count.optional(),
      evidence: count.optional(),
      revisions: count.optional(),
      relations: count.optional(),
      attempts: count.optional(),
    })
    .describe('How many of each part the answer left out. Ask for a part with `include`.'),
});

const itemListOutput = z.object({
  items: z.array(itemListRowView),
  next: z.string().min(1).max(64).nullable(),
});

export type ItemGetAnswer = z.infer<typeof itemGetOutput>;

export type ItemListAnswer = z.infer<typeof itemListOutput>;

// The input and output schemas of `item.get` and `item.list`.
export const itemViews = {
  getIncludeInput: itemGetIncludeInput,
  listIncludeInput: itemListIncludeInput,
  getOutput: itemGetOutput,
  listOutput: itemListOutput,
  attemptRecord: attemptRecordView,
};

function isDistinct(names: readonly string[]): boolean {
  return new Set(names).size === names.length;
}
