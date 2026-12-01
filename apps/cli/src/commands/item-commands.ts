import type { ItemGetInclude } from '@boxxy/contract';
import { makeAnswerRun } from '../cli/make-answer-run.ts';
import { UsageError } from '../cli/usage-error.ts';
import type { Command, CommandArgs } from '../types.ts';
import { parseCriterionDraft, parseCriterionFlag } from './parse-criterion-flag.ts';
import { readFindings } from './read-findings.ts';
import { readItemBody } from './read-item-body.ts';
import { toListedItems } from './to-listed-items.ts';
import { toShownItem } from './to-shown-item.ts';

const designModes = ['agent', 'attended'] as const;
const signoffVerdicts = ['approve', 'send-back'] as const;

const itemStates = [
  'held',
  'idea',
  'ready',
  'blocked',
  'running',
  'waiting',
  'done',
  'archived',
] as const;

// The command shows the whole item, so it names every part that the short view leaves out. The
// `record` part carries every attempt, so `attempts` and `session` are not named.
const showIncludes: ItemGetInclude[] = [
  'outcome',
  'body',
  'acceptance',
  'notes',
  'evidence',
  'revisions',
  'relations',
  'record',
];

export const itemCommands: readonly Command[] = [
  {
    path: ['item', 'file'],
    procedure: 'item.file',
    summary: 'Files a new item of work.',
    options: {
      repo: { type: 'string' },
      title: { type: 'string' },
      outcome: { type: 'string' },
      body: { type: 'string' },
      'body-file': { type: 'string' },
      acceptance: { type: 'string', multiple: true },
      kind: { type: 'string' },
      'design-mode': { type: 'string' },
      security: { type: 'boolean' },
      'blocked-by': { type: 'string', multiple: true },
      label: { type: 'string', multiple: true },
      held: { type: 'string' },
    },
    run: makeAnswerRun(async (call) => {
      const held = call.args.string('held');
      const security = call.args.flag('security') ? true : undefined;

      return call.client.item.file({
        repo: call.args.requireString('repo'),
        title: call.args.requireString('title'),
        outcome: call.args.requireString('outcome'),
        body: await readItemBody(call),
        acceptance: call.args.strings('acceptance').map((entry) => parseCriterionDraft(entry)),
        blockedBy: call.args.strings('blocked-by'),
        labels: call.args.strings('label'),
        kind: call.args.string('kind'),
        designMode: call.args.oneOf('design-mode', designModes),
        security,
        held: held === undefined ? undefined : { reason: held },
      });
    }),
  },
  {
    path: ['item', 'edit'],
    procedure: 'item.edit',
    summary: 'Replaces the given fields of an item. A flag that is left out changes nothing.',
    options: {
      title: { type: 'string' },
      outcome: { type: 'string' },
      body: { type: 'string' },
      'body-file': { type: 'string' },
      acceptance: { type: 'string', multiple: true },
      'design-mode': { type: 'string' },
      security: { type: 'boolean' },
      'no-security': { type: 'boolean' },
      label: { type: 'string', multiple: true },
    },
    run: makeAnswerRun(async (call) => {
      const acceptance = call.args.strings('acceptance');
      const labels = call.args.strings('label');
      const security = pickSecurityEdit(call.args);

      return call.client.item.edit({
        item: call.args.positional(0, 'item'),
        title: call.args.string('title'),
        outcome: call.args.string('outcome'),
        body: await readItemBody(call),
        designMode: call.args.oneOf('design-mode', designModes),
        security,
        acceptance:
          acceptance.length === 0
            ? undefined
            : acceptance.map((entry) => parseCriterionFlag(entry)),
        labels: labels.length === 0 ? undefined : labels,
      });
    }),
  },
  {
    path: ['item', 'close'],
    procedure: 'item.close',
    summary: 'Closes an item and ends its live attempt. With --of, closes it as a duplicate.',
    options: { reason: { type: 'string' }, of: { type: 'string' } },
    run: makeAnswerRun((call) =>
      call.client.item.close({
        item: call.args.positional(0, 'item'),
        reason: call.args.requireString('reason'),
        of: call.args.string('of'),
      }),
    ),
  },
  {
    path: ['item', 'retry'],
    procedure: 'item.retry',
    summary: 'Lifts a hold and resets the attempt counts. With --phase, sets the position.',
    options: { phase: { type: 'string' } },
    run: makeAnswerRun((call) =>
      call.client.item.retry({
        item: call.args.positional(0, 'item'),
        phase: call.args.string('phase'),
      }),
    ),
  },
  {
    path: ['item', 'signoff'],
    procedure: 'item.signoff',
    summary: 'Approves the head of an item that waits for a sign-off, or sends the item back.',
    options: {
      head: { type: 'string' },
      verdict: { type: 'string' },
      findings: { type: 'string' },
      'findings-file': { type: 'string' },
    },
    run: makeAnswerRun(async (call) =>
      call.client.item.signoff({
        item: call.args.positional(0, 'item'),
        head: call.args.requireString('head'),
        verdict: call.args.requireOneOf('verdict', signoffVerdicts),
        findings: await readFindings(call),
      }),
    ),
  },
  {
    path: ['item', 'wake'],
    procedure: 'item.wake',
    summary: 'Asks boxxy to wake the sleeping session of an item.',
    options: {},
    run: makeAnswerRun((call) => call.client.item.wake({ item: call.args.positional(0, 'item') })),
  },
  {
    path: ['item', 'release'],
    procedure: 'item.release',
    summary: 'Releases a held item, so triage starts on the next tick.',
    options: {},
    run: makeAnswerRun((call) =>
      call.client.item.release({ item: call.args.positional(0, 'item') }),
    ),
  },
  {
    path: ['item', 'note'],
    procedure: 'item.note',
    summary: 'Appends a note to an item. The next attempt reads it.',
    options: { text: { type: 'string' } },
    run: makeAnswerRun((call) =>
      call.client.item.note({
        item: call.args.positional(0, 'item'),
        text: call.args.requireString('text'),
      }),
    ),
  },
  {
    path: ['item', 'show'],
    procedure: 'item.get',
    summary:
      'Shows one item with its body, position, notes, attempts without their prompts, relations and pull requests.',
    options: {},
    run: makeAnswerRun(async (call) => {
      const answer = await call.client.item.get({
        item: call.args.positional(0, 'item'),
        include: showIncludes,
      });

      return toShownItem(answer);
    }),
  },
  {
    path: ['attempt', 'get'],
    procedure: 'attempt.get',
    summary: 'Shows one attempt in full, with its launch prompt, input and close-out.',
    options: {},
    run: makeAnswerRun((call) =>
      call.client.attempt.get({ attempt: call.args.positional(0, 'attempt') }),
    ),
  },
  {
    path: ['item', 'list'],
    procedure: 'item.list',
    summary: 'Lists items, newest first, with filters.',
    options: {
      state: { type: 'string' },
      held: { type: 'boolean' },
      repo: { type: 'string' },
      phase: { type: 'string' },
      text: { type: 'string' },
      label: { type: 'string' },
      limit: { type: 'string' },
      after: { type: 'string' },
    },
    run: makeAnswerRun(async (call) => {
      const answer = await call.client.item.list({
        state: pickListState(call.args),
        repo: call.args.string('repo'),
        phase: call.args.string('phase'),
        text: call.args.string('text'),
        label: call.args.string('label'),
        limit: call.args.integer('limit'),
        after: call.args.string('after'),
        include: ['outcome', 'acceptance', 'record'],
      });

      return toListedItems(answer);
    }),
  },
];

// `--security` sets the mark and `--no-security` clears it; neither leaves it as it is.
function pickSecurityEdit(args: CommandArgs): boolean | undefined {
  const isSet = args.flag('security');
  const isCleared = args.flag('no-security');

  if (isSet && isCleared) {
    throw new UsageError('--security and --no-security contradict each other; give one');
  }

  if (isSet) {
    return true;
  }

  return isCleared ? false : undefined;
}

type ItemListState = (typeof itemStates)[number];

// `--held` is the short form of `--state held`, so it refuses any other state.
function pickListState(args: CommandArgs): ItemListState | undefined {
  const state = args.oneOf('state', itemStates);

  if (!args.flag('held')) {
    return state;
  }

  if (state !== undefined && state !== 'held') {
    throw new UsageError('--held lists held items only, so it takes no other --state');
  }

  return 'held';
}
