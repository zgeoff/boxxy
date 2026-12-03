import {
  attemptSummarySchema,
  closeOutAnswerSchema,
  costToLandSchema,
  itemBodyMaxChars,
  itemViewSchema,
  limitFillSchema,
  loadRejectionSchema,
  positionSchema,
  stageTimeSchema,
} from '@boxxy/model';
import { oc } from '@orpc/contract';
import { z } from 'zod';
import { attemptGetContract } from './attempts/attempt-get-contract.ts';
import { attemptTranscriptContract } from './attempts/attempt-transcript-contract.ts';
import { buildAttemptNoteContract } from './attempts/build-attempt-note-contract.ts';
import { authContract } from './auth-contract.ts';
import { capacityRefusalsSchema } from './capacity-refusals-schema.ts';
import { attemptEvidenceOutput } from './evidence/attempt-evidence-output.ts';
import { buildAttemptEvidenceInput } from './evidence/build-attempt-evidence-input.ts';
import { itemReadContract } from './item-read-contract.ts';
import { criterionDraftInput, criterionInput } from './items/criterion-input.ts';
import { itemViews } from './items/item-views.ts';
import { itemSignoffContract, signoffContract } from './items/signoff-contract.ts';
import { noticesContract } from './notices-contract.ts';
import { outboxStatusSchema } from './outbox-status-schema.ts';
import { makeDestructiveWriteTool } from './tools/make-destructive-write-tool.ts';
import { makeIdempotentWriteTool } from './tools/make-idempotent-write-tool.ts';
import { makeOutsideDestructiveWriteTool } from './tools/make-outside-destructive-write-tool.ts';
import { makeOutsideReadTool } from './tools/make-outside-read-tool.ts';
import { makeOutsideWriteTool } from './tools/make-outside-write-tool.ts';
import { makeReadTool } from './tools/make-read-tool.ts';
import { makeWriteTool } from './tools/make-write-tool.ts';

// The wire rules are in section B of the API sketch: no transform in an input, times as ISO 8601,
// a maximum on every string and list, and a release that removes or renames nothing.

const id = z.string().min(1).max(64);
const itemId = id.describe('The item ID, such as i-12.');
const time = z.iso.datetime({ offset: true });

const reason = z
  .string()
  .min(1)
  .max(500)
  .describe('Why, in one sentence. It is stored with the change.');

const designMode = z.enum(['agent', 'attended']);
const instantOrNull = z.number().nullable();
const count = z.number().int();
const text50 = z.string().min(1).max(50);
const text100 = z.string().min(1).max(100);
const text200 = z.string().min(1).max(200);
const itemOutput = z.object({ item: id });

const itemFiledOutput = z.object({
  item: id,
  ref: id.describe('The short reference of the new item, such as i-12.'),
});

const leverOutput = z.object({ lever: count });
const itemInput = z.object({ item: itemId });
const itemGetInput = z.object({ item: itemId, include: itemViews.getIncludeInput });
const emptyInput = z.object({});

// No field of a session or hook call names a session: the server takes it from the proven caller.
// The attempt ID names the attempt, so a call made for an older attempt of a kept session fails.
const sessionRef = z.object({
  attempt: id.describe('The ID of the attempt this call is for, as attempt_current gave it.'),
  agentSession: id.optional().describe("The agent's own session ID, when the caller knows it."),
  product: z.enum(['claude_code', 'codex']).optional(),
});

const notFoundData = z.object({ item: id });
const notFound = { NOT_FOUND: { message: 'no such item', data: notFoundData } };
const pepysUnavailableData = z.object({ reason: z.string() });

const pepysErrors = {
  ...notFound,
  PEPYS_NOT_CONFIGURED: { message: 'this boxxy server has no pepys address' },
  PEPYS_UNAVAILABLE: { message: 'pepys did not answer', data: pepysUnavailableData },
};

// How many facts of one item the outbox has not sent yet.
const behind = z.object({ facts: count, oldestAt: instantOrNull });

const attemptRefusal = z.object({
  kind: z.literal('refused'),
  reason: z.enum(['no-attempt', 'not-current']),
});

const itemBody = z
  .string()
  .max(itemBodyMaxChars)
  .describe(
    'Markdown for the agent: context, scope, permissions and notes, by convention under "## Context", "## Scope", "## Permissions" and "## Notes for the agent". The whole launch prompt carries it.',
  );

const factTooLarge = {
  FACT_TOO_LARGE: {
    message: 'the change makes a fact larger than the outbox sends',
    data: z.object({ bytes: count, max: count }),
  },
};

const itemFileInput = z.object({
  repo: text200.describe('The repository, as owner/name.'),
  title: text200,
  outcome: z.string().min(1).max(4000).describe('What is true when the item is done.'),
  body: itemBody.default(''),
  acceptance: z
    .array(criterionDraftInput)
    .max(30)
    .default([])
    .describe('One check per entry. When it is empty, triage or the design writes the list.'),
  kind: id.optional().describe('The item kind. Triage sets it when absent.'),
  designMode: designMode
    .optional()
    .describe('attended: the owner works with the agent in the design session.'),
  security: z.boolean().optional().describe('true sets the security mark.'),
  blockedBy: z.array(itemId).max(20).default([]),
  labels: z.array(text50).max(20).default([]).describe('Free labels, such as "infra".'),
  held: z.object({ reason }).optional().describe('Held: no phase runs until item_release.'),
});

const itemEditInput = z.object({
  item: itemId,
  title: text200.optional(),
  outcome: z.string().min(1).max(4000).optional(),
  body: itemBody.optional().describe('The whole new body.'),
  acceptance: z.array(criterionInput).max(30).optional(),
  designMode: designMode.optional(),
  security: z.boolean().optional().describe('true sets the security mark; false clears it.'),
  labels: z.array(text50).max(20).optional().describe('The whole new list of labels.'),
});

const itemCloseInput = z.object({
  item: itemId,
  reason,
  of: itemId.optional().describe('The item that this one duplicates.'),
});

const endedAttempt = z.object({ attempt: id, how: z.enum(['settled', 'closing']) });
const itemCloseOutput = z.object({ item: id, ended: z.array(endedAttempt) });

const itemRetryInput = z.object({
  item: itemId,
  phase: id.optional().describe('triage, design, build or review.'),
});

const itemWakeOutput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('requested'), attempt: id, atcSession: id.nullable() }),
  z.object({ kind: z.literal('not-sleeping') }),
]);

const itemReleaseOutput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('released'), item: id }),
  z.object({ kind: z.literal('refused'), reason: z.literal('not-held') }),
]);

const itemNoteInput = z.object({ item: itemId, text: z.string().min(1).max(8000) });
const itemNoteOutput = z.object({ item: id, seq: count });

const itemListInput = z.object({
  state: z
    .enum(['held', 'idea', 'ready', 'blocked', 'running', 'waiting', 'done', 'archived'])
    .optional()
    .describe('Only items in this state. "held" lists the held items only.'),
  repo: text200.optional(),
  phase: id.optional().describe('Only items that stand at this phase.'),
  text: text200.optional().describe('Only items whose title, outcome or notes hold this text.'),
  label: text50.optional().describe('Only items with this label.'),
  limit: z.number().int().min(1).max(50).default(20),
  after: id.optional().describe('The `next` value of the call before.'),
  include: itemViews.listIncludeInput,
});

const relationAddInput = z.object({
  source: itemId,
  type: id.describe('The relation type: "blocks", "duplicate-of" or "relates-to".'),
  target: itemId,
});

const relationAddOutput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('added') }),
  z.object({ kind: z.literal('refused'), reason: z.enum(['cycle', 'exists', 'unknown-type']) }),
]);

const relationRemoveInput = z.object({ source: itemId, type: id, target: itemId });

const attemptSkills = z.object({
  pin: z.object({ source: z.string(), ref: z.string() }).nullable(),
  names: z.array(z.string()),
});

const attemptNote = z.object({ seq: count, text: z.string(), at: z.number() });

const attemptCloseOutShape = z.object({
  phase: id,
  schema: z.json().describe('The JSON Schema of the close-out body of this phase.'),
  outcomes: z.array(z.string()),
});

const attemptCurrentOutput = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('attempt'),
    attempt: attemptSummarySchema,
    item: itemViewSchema,
    input: z.json(),
    closeOut: attemptCloseOutShape,
    skills: attemptSkills,
    notes: z.array(attemptNote),
  }),
  attemptRefusal,
]);

const attemptCloseOutInput = z.object({
  session: sessionRef,
  closeOut: z.unknown().describe('The close-out body. Get its schema from attempt_current.'),
});

const attemptEvidenceInput = buildAttemptEvidenceInput(sessionRef);

const bindSessionInput = z.object({
  session: sessionRef.required(),
  seenAt: time,
  missingSkills: z.array(text100).max(50).optional(),
});

const bindSessionOutput = z.discriminatedUnion('kind', [
  z.object({ kind: z.enum(['bound', 'no-attempt', 'not-current', 'skill-missing']) }),
  z.object({ kind: z.literal('fault'), fault: z.literal('agent-session-owned'), holder: id }),
]);

const recordPullRequestInput = z.object({ session: sessionRef, url: z.url().max(500) });

const recordPullRequestOutput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('linked'), repo: z.string(), number: count, repeat: z.boolean() }),
  z.object({ kind: z.literal('retry') }),
  z.object({
    kind: z.literal('refused'),
    reason: z.enum(['no-attempt', 'not-current', 'not-a-pull-request-url', 'linked-elsewhere']),
  }),
]);

const deferInput = z.object({ item: itemId, until: time.optional(), reason });

const expediteInput = z.object({
  items: z.array(itemId).min(1).max(20),
  reason,
  expires: time.optional(),
});

const runnerAttempt = z.object({
  attempt: itemViews.attemptRecord,
  title: z.string(),
  waitingSince: time.nullable(),
});

const rulesLastRejected = z.object({
  commit: z.string(),
  rejections: z.array(loadRejectionSchema),
});

const rulesStatus = z.object({
  version: z.string(),
  commit: z.string(),
  lastRejected: rulesLastRejected.nullable(),
});

// While the runner is paused: since when, by whom, and why. `since` and `by` are null for a pause
// stored before the runner recorded them.
const runnerPause = z.object({
  since: time.nullable(),
  by: z.string().nullable(),
  reason: z.string().nullable(),
});

const runnerStatusOutput = z.object({
  paused: z.boolean(),
  pause: runnerPause.nullable(),
  limits: z.array(limitFillSchema),
  attempts: z.array(runnerAttempt),
  strays: z.array(itemViews.attemptRecord),
  capacityRefusals: capacityRefusalsSchema,

  // hold notices that the notifier has not sent; `lastError` is the reason of the most recent
  // try that was not sent
  notices: z.object({
    unsent: count,
    oldestUnsentAt: time.nullable(),
    lastError: z.string().nullable(),
  }),
  outbox: outboxStatusSchema,
  rules: rulesStatus,
});

const dryRunInput = z.object({
  rules: z.string().min(1).max(200_000).describe('The text of the rules file to try.'),
});

const dryRunItem = z.object({
  item: id,
  now: positionSchema,

  // `then` is the wire name of the position the item would get
  // oxlint-disable-next-line unicorn/no-thenable -- a plain wire field, never awaited
  then: positionSchema,
  moved: z.boolean(),
});

const dryRunOutput = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('loaded'),
    version: z.string(),
    moved: count,
    items: z.array(dryRunItem),
  }),
  z.object({ kind: z.literal('rejected'), rejections: z.array(loadRejectionSchema) }),
]);

const reportCostOutput = costToLandSchema.extend({ item: id, behind });
const reportStageTimesOutput = stageTimeSchema.extend({ item: id, behind });

export const contract = {
  item: {
    // Writes `boxxy.item.filed`, and one `boxxy.relation.added` per `blockedBy`. With `held`, the
    // same change writes the `item.held` lever and its `boxxy.lever.recorded`.
    file: makeWriteTool(
      'item_file',
      'Files a new item of work. boxxy runs it through triage, design, build and review. Returns the item ID and its short reference.',
    )
      .errors({
        NOT_FOUND: { message: 'a blockedBy item does not exist', data: notFoundData },
        REPO_NOT_CONFIGURED: {
          message: 'the server configuration names no such repository',
          data: z.object({ repo: z.string() }),
        },
        ...factTooLarge,
      })
      .input(itemFileInput)
      .output(itemFiledOutput),

    // Writes `boxxy.item.edited`. The edit does not change a field that is absent.
    edit: makeWriteTool(
      'item_edit',
      'Replaces the given fields of an item. A field that is left out does not change.',
    )
      .errors({ ...notFound, ...factTooLarge })
      .input(itemEditInput)
      .output(itemOutput),

    // Writes `boxxy.item.closed` and ends the item's live attempt in the same change. It is also
    // the owner's confirm of a triage `declined` or `duplicate`. With `of`, the same change adds
    // the relation `duplicate-of` from this item to `of`.
    close: makeDestructiveWriteTool(
      'item_close',
      'Closes an item so that boxxy starts no more work on it, and ends the attempt that runs or sleeps on it.',
    )
      .errors(notFound)
      .input(itemCloseInput)
      .output(itemCloseOutput),

    // Writes `boxxy.lever.recorded`. With no `phase`, on an item that triage holds as `declined`,
    // `duplicate` or `needs-owner`, it sends the item back to triage.
    retry: makeWriteTool(
      'item_retry',
      'Lifts a hold on an item and resets its attempt counts. With phase, also sends the item back to that phase.',
    )
      .errors({
        ...notFound,
        UNKNOWN_PHASE: { message: 'the pipeline of the item has no such phase' },
        ITEM_HELD: { message: 'the item is held; release it with item_release first' },
      })
      .input(itemRetryInput)
      .output(leverOutput),

    ...itemSignoffContract,

    // The owner knows the item, so this door takes the item only. Writes
    // `boxxy.attempt.wake_requested`.
    wake: makeIdempotentWriteTool(
      'item_wake',
      'Asks boxxy to wake the sleeping session of an item. The session resumes when a seat is free. Returns the atc session to attach.',
    )
      .errors(notFound)
      .input(itemInput)
      .output(itemWakeOutput),

    // Writes `boxxy.lever.recorded` with an `item.release` lever. A `refused` answer is normal
    // flow: the item is not held.
    release: makeIdempotentWriteTool(
      'item_release',
      'Releases a held item, so boxxy starts its pipeline, from triage, on the next tick.',
    )
      .errors(notFound)
      .input(itemInput)
      .output(itemReleaseOutput),

    // Notes are append-only. Writes `boxxy.item.noted` with the full text.
    note: makeWriteTool(
      'item_note',
      'Appends a note to an item. A note cannot be changed or removed. The next attempt of the item reads every note.',
    )
      .errors(notFound)
      .input(itemNoteInput)
      .output(itemNoteOutput),

    get: makeReadTool(
      'item_get',
      'Returns a short view of one item: its state, position, labels, the latest 3 attempts, its pull requests and, while it is held, waiting or blocked, its latest note. `more` counts the parts the view leaves out; name the ones you want in `include`, such as `record` for the structured state and every attempt.',
    )
      .errors(notFound)
      .input(itemGetInput)
      .output(itemViews.getOutput),

    // 50 items per call at most, so one answer stays small for a model. `next` is the cursor.
    list: makeReadTool(
      'item_list',
      'Lists items, newest first, one row each: reference, title, kind, repo, state, position and filing time. Name `outcome`, `acceptance` or `record` in `include` to add them to each row.',
    )
      .input(itemListInput)
      .output(itemViews.listOutput),
  },

  signoff: signoffContract,

  relation: {
    // Writes `boxxy.relation.added`. A `refused` answer is normal flow, so it is in the output.
    add: makeIdempotentWriteTool(
      'relation_add',
      'Adds a relation from one item to another, such as "blocks". Refuses a relation that closes a cycle.',
    )
      .errors(notFound)
      .input(relationAddInput)
      .output(relationAddOutput),

    // Writes `boxxy.relation.removed`.
    remove: makeDestructiveWriteTool('relation_remove', 'Removes a relation between two items.')
      .errors(notFound)
      .input(relationRemoveInput)
      .output(z.object({ removed: z.boolean() })),
  },

  attempt: {
    ...attemptGetContract,
    ...attemptTranscriptContract,

    // No input: it answers with the latest attempt of the proven caller's session, which is how
    // every session learns its attempt ID, and `closeOut` names the close-out that attempt takes.
    current: makeReadTool(
      'attempt_current',
      'Returns the attempt that this session carries: its item, its phase, its input, and the schema of the close-out it must send.',
    )
      .input(emptyInput)
      .output(attemptCurrentOutput),

    // One procedure takes the close-out of every phase. The phase comes from the attempt row, and
    // that phase kind's parser reports every problem at once, so `closeOut` is `unknown` on the
    // wire. Writes `boxxy.attempt.closed_out`, and the attempt moves to `closing`.
    closeOut: makeOutsideDestructiveWriteTool(
      'attempt_close_out',
      'Sends the close-out of the attempt that this session carries. The first valid close-out is final. A rejected answer lists every problem; fix them and send again.',
    )
      .input(attemptCloseOutInput)
      .output(closeOutAnswerSchema),

    // Writes `boxxy.evidence.recorded`. The fact ID is what a build close-out cites per criterion.
    evidence: makeOutsideWriteTool(
      'attempt_evidence',
      'Records one piece of evidence for the attempt of this session: a test, a CI run, a live check, a CI check by name or a verify feature by name. The server reads a check or a verdict from GitHub at the pull request head, and records it only when it passed. Returns the evidence ID to cite in the close-out.',
    )
      .input(attemptEvidenceInput)
      .output(attemptEvidenceOutput),
    ...buildAttemptNoteContract(sessionRef),
    ...itemReadContract,

    // A hook program calls it, as `boxxy hook session-start`, after it has fetched the skills.
    // `missingSkills` names each listed skill that is absent after the fetch.
    bindSession: oc.input(bindSessionInput).output(bindSessionOutput),

    // A hook program calls it, as `boxxy hook post-tool-use`. It reads the forge before it
    // writes; `retry` means the forge did not answer and the call wrote nothing.
    recordPullRequest: oc.input(recordPullRequestInput).output(recordPullRequestOutput),
  },

  // Each lever writes one `boxxy.lever.recorded` per item.
  plan: {
    defer: makeWriteTool(
      'plan_defer',
      'Holds an item back from dispatch until a time, or until plan_undefer.',
    )
      .errors(notFound)
      .input(deferInput)
      .output(leverOutput),

    undefer: makeWriteTool('plan_undefer', 'Ends the deferral of an item.')
      .errors(notFound)
      .input(itemInput)
      .output(leverOutput),

    expedite: makeWriteTool(
      'plan_expedite',
      'Puts items at the front of their pools, in the order given. It stops no running attempt.',
    )
      .errors(notFound)
      .input(expediteInput)
      .output(z.object({ levers: z.array(count) })),

    unexpedite: makeWriteTool('plan_unexpedite', 'Ends the expedite of an item.')
      .errors(notFound)
      .input(itemInput)
      .output(leverOutput),
  },

  runner: {
    status: makeReadTool(
      'runner_status',
      'Returns what boxxy does now: each limit and its seats, each live or sleeping attempt with its atc session, stray sessions, the paused flag with who paused the runner, when and why, the rules version, and how far the fact outbox is behind.',
    )
      .input(emptyInput)
      .output(runnerStatusOutput),

    // These two write the runner row and one fact each, unless the runner is already in that state.
    pause: makeIdempotentWriteTool(
      'runner_pause',
      'Stops boxxy from claiming new work. Running attempts go on.',
    )
      .input(z.object({ reason: reason.optional() }))
      .output(z.object({ paused: z.literal(true) })),
    resume: makeIdempotentWriteTool('runner_resume', 'Lets boxxy claim new work again.')
      .input(emptyInput)
      .output(z.object({ paused: z.literal(false) })),
  },

  notices: noticesContract,

  outbox: {
    // Clears the park mark of every parked outbox row, and wakes the sender.
    retry: oc.input(emptyInput).output(z.object({ unparked: count })),
  },

  auth: authContract,

  rules: {
    // The server loads the given text with the phase kinds it runs, and answers, for each open
    // item, the position it has now and the position it would get. It writes nothing. A file that
    // does not load is normal flow, so `rejected` is in the output.
    dryRun: oc.input(dryRunInput).output(dryRunOutput),
  },

  // Both read pepys, and only these two do. `item` is boxxy's own item ID.
  report: {
    cost: makeOutsideReadTool(
      'report_cost',
      'Returns what one item cost: one line per phase, product and model, with rework apart, and totals. The numbers come from pepys and can be behind; `behind` says by how many facts. A cost of null is not known.',
    )
      .errors(pepysErrors)
      .input(itemInput)
      .output(reportCostOutput),

    stageTimes: makeOutsideReadTool(
      'report_stage_times',
      'Returns how long one item took in each of seven steps: triage, design, build, review, merge, release, deploy. Also the rework count and time, the wait for review, and the time its sessions slept. A step that has not happened is null.',
    )
      .errors(pepysErrors)
      .input(itemInput)
      .output(reportStageTimesOutput),
  },
};
