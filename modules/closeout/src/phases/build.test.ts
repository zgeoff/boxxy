import { expect, test } from 'bun:test';
import { brandSchemas, closeOutSchema } from '@boxxy/model';
import type { BuildCloseOut } from '@boxxy/model';
import { buildMockEvidenceRow } from '@boxxy/model/test-utils/build-mock-evidence-row';
import { buildMockFactId } from '@boxxy/model/test-utils/build-mock-fact-id';
import { buildMockGateReading } from '@boxxy/model/test-utils/build-mock-gate-reading';
import { buildMockMergeCloseOut } from '@boxxy/model/test-utils/build-mock-merge-close-out';
import { buildMockSettledAttemptRow } from '@boxxy/model/test-utils/build-mock-settled-attempt-row';
import { buildMockV1AttemptRow } from '@boxxy/model/test-utils/build-mock-v1-attempt-row';
import { buildMockV1ItemView } from '@boxxy/model/test-utils/build-mock-v1-item-view';
import { buildMockV1PullRequestRow } from '@boxxy/model/test-utils/build-mock-v1-pull-request-row';
import { build } from './build.ts';

test('it accepts a built close-out that cites the attempt evidence for every criterion', () => {
  const item = buildMockV1ItemView({
    acceptance: [{ id: brandSchemas.criterionId.parse('a1'), text: 'Retries once', evidence: [] }],
  });

  const row = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'built' },
    criteria: [{ criterion: 'a1', evidence: row.factId }],
    openItems: [{ kind: 'core.issue', title: 'Show upload progress', body: 'Uploads look stuck' }],
    friction: [{ target: { kind: 'lint', name: 'max-depth' }, change: 'Allow 5 in parsers' }],
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set([brandSchemas.itemKindName.parse('core.issue')]),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'valid',
    closeOut: { ...raw, frictionDropped: 0 },
  });
});

test('it rejects an open item of a kind the rules lack, once for each kind', () => {
  const item = buildMockV1ItemView({ acceptance: [] });
  const row = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'blocked', reason: 'The upload service is down' },
    criteria: [],
    openItems: [
      { kind: 'core.epic', title: 'Show upload progress', body: '' },
      { kind: 'core.epic', title: 'Show download progress', body: '' },
    ],
    friction: [],
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set([brandSchemas.itemKindName.parse('core.issue')]),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'invalid',
    problems: [{ kind: 'unknown-kind', itemKind: 'core.epic' }],
  });
});

test('it accepts a blocked close-out that cites no evidence', () => {
  const item = buildMockV1ItemView({
    acceptance: [{ id: brandSchemas.criterionId.parse('a1'), text: 'Retries once', evidence: [] }],
  });

  const row = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'blocked', reason: 'The upload service is down' },
    criteria: [],
    openItems: [],
    friction: [],
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'valid',
    closeOut: { ...raw, frictionDropped: 0 },
  });
});

test('it rejects a relation to an item the store lacks and a relation named twice', () => {
  const item = buildMockV1ItemView();
  const unknown = buildMockV1ItemView().id;
  const row = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'blocked', reason: 'The settings page must land first' },
    criteria: [],
    openItems: [],
    relations: [
      { type: 'blocks', source: unknown },
      { type: 'blocks', source: unknown },
    ],
    friction: [],
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set([brandSchemas.relationTypeName.parse('blocks')]),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'invalid',
    problems: expect.toIncludeSameMembers([
      { kind: 'unknown-item', item: unknown },
      {
        kind: 'phase-rule',
        message: `the close-out names blocks from ${unknown} more than once`,
      },
    ]),
  });
});

test('it settles a blocked close-out with an effect to add each relation', () => {
  const relation = {
    type: brandSchemas.relationTypeName.parse('blocks'),
    source: buildMockV1ItemView().id,
  };

  const settlement = build.settle({
    repos: new Set(),
    attempt: buildMockV1AttemptRow(),
    item: buildMockV1ItemView(),
    closeOut: {
      result: { kind: 'blocked', reason: 'The settings page must land first' },
      criteria: [],
      openItems: [],
      relations: [relation],
      friction: [],
      frictionDropped: 0,
    },
    now: brandSchemas.instant.parse(1000),
  });

  const effects: unknown = settlement.effects;

  expect(effects).toStrictEqual([{ kind: 'add-relation', relation }]);
});

test('it rejects a close-out that fails the schema, with the path of the bad field', () => {
  const item = buildMockV1ItemView();
  const row = buildMockEvidenceRow();
  const raw = { result: { kind: 'shipped' }, criteria: [], openItems: [], friction: [] };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'invalid',
    problems: [{ kind: 'schema', path: 'result.kind', message: expect.any(String) }],
  });
});

test('it rejects a close-out that cites a criterion the item lacks', () => {
  const item = buildMockV1ItemView({
    acceptance: [{ id: brandSchemas.criterionId.parse('a1'), text: 'Retries once', evidence: [] }],
  });

  const row = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'abandoned', reason: 'The item is out of date' },
    criteria: [{ criterion: 'a7', evidence: row.factId }],
    openItems: [],
    friction: [],
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'invalid',
    problems: [{ kind: 'unknown-criterion', criterion: 'a7' }],
  });
});

test('it rejects a close-out that cites evidence of another attempt', () => {
  const item = buildMockV1ItemView({
    acceptance: [{ id: brandSchemas.criterionId.parse('a1'), text: 'Retries once', evidence: [] }],
  });

  const row = buildMockEvidenceRow();
  const other = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'abandoned', reason: 'The item is out of date' },
    criteria: [{ criterion: 'a1', evidence: other.factId }],
    openItems: [],
    friction: [],
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'invalid',
    problems: [{ kind: 'foreign-evidence', evidence: other.factId }],
  });
});

test('it rejects a built close-out with a criterion that has no evidence', () => {
  const item = buildMockV1ItemView({
    acceptance: [
      { id: brandSchemas.criterionId.parse('a1'), text: 'Retries once', evidence: [] },
      { id: brandSchemas.criterionId.parse('a2'), text: 'Logs the retry', evidence: [] },
    ],
  });

  const row = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'built' },
    criteria: [{ criterion: 'a1', evidence: row.factId }],
    openItems: [],
    friction: [],
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'invalid',
    problems: [{ kind: 'built-without-evidence', criteria: ['a2'] }],
  });
});

test('it returns all three problems of a close-out that has three', () => {
  const item = buildMockV1ItemView({
    acceptance: [
      { id: brandSchemas.criterionId.parse('a1'), text: 'Retries once', evidence: [] },
      { id: brandSchemas.criterionId.parse('a2'), text: 'Logs the retry', evidence: [] },
    ],
  });

  const row = buildMockEvidenceRow();
  const other = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'built' },
    criteria: [
      { criterion: 'a1', evidence: other.factId },
      { criterion: 'a9', evidence: row.factId },
    ],
    openItems: [],
    friction: [],
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'invalid',
    problems: [
      { kind: 'unknown-criterion', criterion: 'a9' },
      { kind: 'foreign-evidence', evidence: other.factId },
      { kind: 'built-without-evidence', criteria: ['a1', 'a2'] },
    ],
  });
});

test('it returns every schema problem of a close-out at once', () => {
  const item = buildMockV1ItemView();
  const row = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'blocked' },
    criteria: [{ criterion: 'b1', evidence: row.factId }],
    openItems: [{ kind: '', title: 'Show upload progress', body: 'Uploads look stuck' }],
    friction: [],
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'invalid',
    problems: expect.toIncludeSameMembers([
      { kind: 'schema', path: 'result.reason', message: expect.any(String) },
      { kind: 'schema', path: 'criteria[0].criterion', message: expect.any(String) },
      { kind: 'schema', path: 'openItems[0].kind', message: expect.any(String) },
    ]),
  });
});

test('it rejects a friction entry whose target kind is outside the list, at its own index', () => {
  const item = buildMockV1ItemView({ acceptance: [] });
  const row = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'built' },
    criteria: [],
    openItems: [],
    friction: [
      { change: 'Say where to seed faker' },
      { target: { kind: 'wiki', name: 'testing' }, change: 'Say where to seed faker' },
    ],
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'invalid',
    problems: [{ kind: 'schema', path: 'friction[1].target.kind', message: expect.any(String) }],
  });
});

test('it drops each friction entry with no target and counts it in frictionDropped', () => {
  const item = buildMockV1ItemView({ acceptance: [] });
  const row = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'built' },
    criteria: [],
    openItems: [],
    friction: [
      { change: 'Say where to seed faker' },
      { target: { kind: 'skill', name: 'testing' }, change: 'Say where to seed faker' },
      { target: null, change: 'Make the build faster' },
    ],
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'valid',
    closeOut: {
      result: { kind: 'built' },
      criteria: [],
      openItems: [],
      friction: [{ target: { kind: 'skill', name: 'testing' }, change: 'Say where to seed faker' }],
      frictionDropped: 2,
    },
  });
});

test('it sets frictionDropped itself and ignores a count the agent sends', () => {
  const item = buildMockV1ItemView({ acceptance: [] });
  const row = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'built' },
    criteria: [],
    openItems: [],
    friction: [],
    frictionDropped: 4,
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'valid',
    closeOut: { ...raw, frictionDropped: 0 },
  });
});

test('it rejects a close-out that is not an object', () => {
  const item = buildMockV1ItemView();
  const row = buildMockEvidenceRow();

  const parsed: unknown = build.closeOut.parse('built', {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'invalid',
    problems: [{ kind: 'schema', path: '', message: expect.any(String) }],
  });
});

test('it rejects a close-out whose friction is not a list', () => {
  const item = buildMockV1ItemView({ acceptance: [] });
  const row = buildMockEvidenceRow();
  const raw = { result: { kind: 'built' }, criteria: [], openItems: [], friction: 'too slow' };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'invalid',
    problems: [{ kind: 'schema', path: 'friction', message: expect.any(String) }],
  });
});

test('it rejects a close-out with a key that no build close-out has', () => {
  const item = buildMockV1ItemView({ acceptance: [] });
  const row = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'built' },
    criteria: [],
    openItems: [],
    friction: [],
    learnings: 'Uploads are hard',
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set(),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'invalid',
    problems: [{ kind: 'schema', path: '', message: expect.stringContaining('learnings') }],
  });
});

test('it settles a built close-out with the open items to file and the cited evidence', () => {
  const first = buildMockFactId();
  const cited = buildMockFactId();

  const item = buildMockV1ItemView({
    acceptance: [
      { id: brandSchemas.criterionId.parse('a1'), text: 'Retries once', evidence: [first] },
      { id: brandSchemas.criterionId.parse('a2'), text: 'Logs the retry', evidence: [] },
    ],
  });

  const openItem = {
    kind: 'core.issue',
    title: 'Show upload progress',
    body: 'Uploads look stuck',
  };

  const settlement: unknown = build.settle({
    repos: new Set(),
    attempt: buildMockV1AttemptRow(),
    item,
    closeOut: {
      result: { kind: 'built' },
      criteria: [
        { criterion: 'a1', evidence: first },
        { criterion: 'a2', evidence: cited },
      ],
      openItems: [openItem],
      friction: [],
      frictionDropped: 0,
    },
    now: brandSchemas.instant.parse(1000),
  });

  expect(settlement).toStrictEqual({
    state: 'succeeded',
    failure: null,
    outcome: 'built',
    effects: [
      {
        kind: 'file-item',
        item: {
          kind: 'core.idea',
          title: 'Show upload progress',
          body: 'Uploads look stuck\n\nThe build that found this suggested the kind `core.issue`.',
        },
      },
      {
        kind: 'set-acceptance',
        criteria: [
          { id: 'a1', text: 'Retries once', evidence: [first] },
          { id: 'a2', text: 'Logs the retry', evidence: [cited] },
        ],
      },
    ],
    frictionDropped: 0,
  });
});

test('it settles an abandoned close-out as failed, and leaves the acceptance list as it is', () => {
  const cited = buildMockFactId();

  const openItem = {
    kind: 'core.issue',
    title: 'Move the upload code',
    body: 'It is in two repos',
  };

  const settlement: unknown = build.settle({
    repos: new Set(),
    attempt: buildMockV1AttemptRow(),
    item: buildMockV1ItemView({
      acceptance: [
        { id: brandSchemas.criterionId.parse('a1'), text: 'Retries once', evidence: [] },
      ],
    }),
    closeOut: {
      result: { kind: 'abandoned', reason: 'no-capacity' },
      criteria: [{ criterion: 'a1', evidence: cited }],
      openItems: [openItem],
      friction: [],
      frictionDropped: 0,
    },
    now: brandSchemas.instant.parse(1000),
  });

  expect(settlement).toStrictEqual({
    state: 'failed',
    failure: 'abandoned',
    outcome: 'abandoned',
    effects: [
      {
        kind: 'file-item',
        item: {
          kind: 'core.idea',
          title: 'Move the upload code',
          body: 'It is in two repos\n\nThe build that found this suggested the kind `core.issue`.',
        },
      },
    ],
    frictionDropped: 0,
  });
});

test('it gives a build of round 2 the design, the send-back of the review and the pull request', () => {
  const item = buildMockV1ItemView({
    acceptance: [{ id: brandSchemas.criterionId.parse('a1'), text: 'Retries once', evidence: [] }],
  });

  const pullRequest = buildMockV1PullRequestRow();
  const head = brandSchemas.commitSha.parse('e83c5163316f89bfbde7d9ab23ca2e25604af290');

  const history = [
    buildMockV1AttemptRow({
      phase: brandSchemas.phaseName.parse('design'),
      state: 'succeeded',
      closeOut: {
        result: { kind: 'designed', design: { text: 'Retry once', location: null } },
        friction: [],
        frictionDropped: 0,
      },
    }),
    buildMockSettledAttemptRow({
      phase: 'review',
      outcome: 'changes-requested',
      endedAt: 2000,
      closeOut: {
        round: 1,
        cause: 'first',
        reading: buildMockGateReading({
          status: 'blocked',
          why: 'open-findings',
          head,
          open: { high: 1, medium: 2, low: 0 },
          answerHint: 'Reply to each open finding.',
        }),
        unrelatedLines: null,
      },
    }),
  ];

  const input = build.input({
    item,
    attempt: buildMockV1AttemptRow().id,
    history,
    retries: [],
    pullRequests: [pullRequest],
    shipped: [],
    session: null,
  });

  expect(input).toStrictEqual({
    acceptance: [{ id: 'a1', text: 'Retries once' }],
    design: { text: 'Retry once', location: null },
    conclusion: null,
    sentBack: {
      from: 'review',
      head,
      open: { high: 1, medium: 2, low: 0 },
      answerHint: 'Reply to each open finding.',
    },
    stopped: null,
    pullRequest: { repo: pullRequest.repo, number: pullRequest.number, url: pullRequest.url },
  });
});

test('it gives a build the conclusion of the design beside the design', () => {
  const history = [
    buildMockV1AttemptRow({
      phase: brandSchemas.phaseName.parse('design'),
      state: 'succeeded',
      closeOut: {
        result: {
          kind: 'designed',
          design: { text: 'Read the upload logs.', location: null },
          conclusion: 'The retries come from the proxy timeout.',
        },
        friction: [],
        frictionDropped: 0,
      },
    }),
  ];

  const input = build.input({
    item: buildMockV1ItemView({ acceptance: [] }),
    attempt: buildMockV1AttemptRow().id,
    history,
    retries: [],
    pullRequests: [],
    shipped: [],
    session: null,
  });

  expect(input).toStrictEqual({
    acceptance: [],
    design: { text: 'Read the upload logs.', location: null },
    conclusion: 'The retries come from the proxy timeout.',
    sentBack: null,
    stopped: null,
    pullRequest: null,
  });
});

test.each([
  ['a passed review', buildMockGateReading({ status: 'passed' })],
  ['a review with a failed call', buildMockGateReading({ status: 'blocked', why: 'failed-call' })],
])('it gives a build after %s no send-back', (_title, reading) => {
  const history = [
    buildMockSettledAttemptRow({
      phase: 'review',
      outcome: 'passed',
      endedAt: 2000,
      closeOut: { round: 1, cause: 'first', reading, unrelatedLines: null },
    }),
  ];

  const input = build.input({
    item: buildMockV1ItemView({ acceptance: [] }),
    attempt: buildMockV1AttemptRow().id,
    history,
    retries: [],
    pullRequests: [],
    shipped: [],
    session: null,
  });

  expect(input).toStrictEqual({
    acceptance: [],
    design: null,
    conclusion: null,
    sentBack: null,
    stopped: null,
    pullRequest: null,
  });
});

test('it sends a build the findings of a v1 review that asked for changes, as the store reads it', () => {
  const head = brandSchemas.commitSha.parse('e83c5163316f89bfbde7d9ab23ca2e25604af290');

  const stored = closeOutSchema.parse({
    verdict: {
      kind: 'changes-requested',
      findings: [{ title: 'The retry runs twice', body: 'Guard it.', path: 'src/upload.ts' }],
    },
    noslop: {
      version: 7,
      reviewID: 'review-3c9a',
      head,
      counts: { findings: 1, failedCalls: 0, fixChecks: 0 },
      reportBytes: 512,
      report: null,
    },
    friction: [],
    frictionDropped: 0,
  });

  const input = build.input({
    item: buildMockV1ItemView({ acceptance: [] }),
    attempt: buildMockV1AttemptRow().id,
    history: [
      buildMockSettledAttemptRow({
        phase: 'review',
        outcome: 'changes-requested',
        endedAt: 2000,
        closeOut: stored,
      }),
    ],
    retries: [],
    pullRequests: [],
    shipped: [],
    session: null,
  });

  expect(input).toStrictEqual({
    acceptance: [],
    design: null,
    conclusion: null,
    sentBack: {
      from: 'review',
      head,
      open: { high: 1, medium: 0, low: 0 },
      answerHint:
        'Fix each of these findings:\n\n### The retry runs twice\nsrc/upload.ts\nGuard it.',
    },
    stopped: null,
    pullRequest: null,
  });
});

test.each([
  ['the head its review passed', 'e83c5163316f89bfbde7d9ab23ca2e25604af290'],
  ['no head', null],
])('it sends a build the failed features of the latest verify, with %s', (_title, head) => {
  const history = [
    buildMockSettledAttemptRow({
      phase: 'review',
      outcome: 'passed',
      endedAt: 2000,
      closeOut: {
        round: 1,
        cause: 'first',
        reading: buildMockGateReading({ status: 'passed' }),
        unrelatedLines: null,
      },
    }),
    buildMockSettledAttemptRow({
      phase: 'verify',
      outcome: 'failed',
      endedAt: 3000,
      input: { pullRequest: null, head, session: 'fresh' },
      closeOut: {
        result: { kind: 'failed', features: ['upload-retry', 'upload-progress'] },
        session: 'fresh',
        friction: [],
        frictionDropped: 0,
      },
    }),
  ];

  const input = build.input({
    item: buildMockV1ItemView({ acceptance: [] }),
    attempt: buildMockV1AttemptRow().id,
    history,
    retries: [],
    pullRequests: [],
    shipped: [],
    session: null,
  });

  expect(input).toStrictEqual({
    acceptance: [],
    design: null,
    conclusion: null,
    sentBack: { from: 'verify', head, features: ['upload-retry', 'upload-progress'] },
    stopped: null,
    pullRequest: null,
  });
});

test('it gives a build after a verified verify no send-back, though an earlier review asked for changes', () => {
  const history = [
    buildMockSettledAttemptRow({
      phase: 'review',
      outcome: 'changes-requested',
      endedAt: 2000,
      closeOut: {
        round: 1,
        cause: 'first',
        reading: buildMockGateReading({ status: 'blocked', why: 'open-findings' }),
        unrelatedLines: null,
      },
    }),
    buildMockSettledAttemptRow({
      phase: 'verify',
      outcome: 'verified',
      endedAt: 3000,
      input: { pullRequest: null, head: null, session: 'fresh' },
      closeOut: {
        result: { kind: 'verified' },
        session: 'fresh',
        friction: [],
        frictionDropped: 0,
      },
    }),
  ];

  const input = build.input({
    item: buildMockV1ItemView({ acceptance: [] }),
    attempt: buildMockV1AttemptRow().id,
    history,
    retries: [],
    pullRequests: [],
    shipped: [],
    session: null,
  });

  expect(input).toStrictEqual({
    acceptance: [],
    design: null,
    conclusion: null,
    sentBack: null,
    stopped: null,
    pullRequest: null,
  });
});

test('it sends a build the findings of a review that asked for changes after an earlier verify failed', () => {
  const head = brandSchemas.commitSha.parse('e83c5163316f89bfbde7d9ab23ca2e25604af290');

  const history = [
    buildMockSettledAttemptRow({
      phase: 'verify',
      outcome: 'failed',
      endedAt: 2000,
      input: { pullRequest: null, head: null, session: 'fresh' },
      closeOut: {
        result: { kind: 'failed', features: ['upload-retry'] },
        session: 'fresh',
        friction: [],
        frictionDropped: 0,
      },
    }),
    buildMockSettledAttemptRow({
      phase: 'review',
      outcome: 'changes-requested',
      endedAt: 3000,
      closeOut: {
        round: 2,
        cause: 'rework',
        reading: buildMockGateReading({
          status: 'blocked',
          why: 'open-findings',
          head,
          open: { high: 0, medium: 1, low: 0 },
          answerHint: 'Reply to each open finding.',
        }),
        unrelatedLines: null,
      },
    }),
  ];

  const input = build.input({
    item: buildMockV1ItemView({ acceptance: [] }),
    attempt: buildMockV1AttemptRow().id,
    history,
    retries: [],
    pullRequests: [],
    shipped: [],
    session: null,
  });

  expect(input).toStrictEqual({
    acceptance: [],
    design: null,
    conclusion: null,
    sentBack: {
      from: 'review',
      head,
      open: { high: 0, medium: 1, low: 0 },
      answerHint: 'Reply to each open finding.',
    },
    stopped: null,
    pullRequest: null,
  });
});

test.each<[string, (BuildCloseOut['result'] | null)[], string | null]>([
  [
    'a latest build that closed out blocked',
    [{ kind: 'blocked', reason: 'Which queue owns a retry? The guard is pushed.' }],
    'Which queue owns a retry? The guard is pushed.',
  ],
  [
    'a blocked build and then one that ended with no close-out',
    [{ kind: 'blocked', reason: 'Which queue owns a retry?' }, null],
    'Which queue owns a retry?',
  ],
  [
    'a blocked build and then a built one',
    [{ kind: 'blocked', reason: 'Which queue owns a retry?' }, { kind: 'built' }],
    null,
  ],
])('it carries the blocked reason, or none, into a build after %s', (_title, results, stopped) => {
  const history = results.map((result, index) =>
    buildMockSettledAttemptRow({
      phase: 'build',
      outcome: result?.kind ?? 'timed-out',
      state: result?.kind === 'built' ? 'succeeded' : 'failed',
      endedAt: 1000 * (index + 1),
      closeOut:
        result === null
          ? null
          : { result, criteria: [], openItems: [], friction: [], frictionDropped: 0 },
    }),
  );

  const input = build.input({
    item: buildMockV1ItemView({ acceptance: [] }),
    attempt: buildMockV1AttemptRow().id,
    history,
    retries: [],
    pullRequests: [],
    shipped: [],
    session: null,
  });

  expect(input).toStrictEqual({
    acceptance: [],
    design: null,
    conclusion: null,
    sentBack: null,
    stopped,
    pullRequest: null,
  });
});

test.each([
  ['no later grading', 0],
  ['a review that asked for changes before it', -1],
])('it sends a build the owner text of a merge sent back, with %s', (_title, order) => {
  const head = brandSchemas.commitSha.parse('e83c5163316f89bfbde7d9ab23ca2e25604af290');
  const findings = 'The new rule contradicts the old one.\n\nSay which one wins.';

  const review = buildMockSettledAttemptRow({
    phase: 'review',
    outcome: 'changes-requested',
    endedAt: 1000,
    closeOut: {
      round: 1,
      cause: 'first',
      reading: buildMockGateReading({ status: 'blocked', why: 'open-findings' }),
      unrelatedLines: null,
    },
  });

  const merge = buildMockSettledAttemptRow({
    phase: 'merge',
    outcome: 'changes-requested',
    state: 'failed',
    endedAt: 2000,
    closeOut: buildMockMergeCloseOut({
      outcome: 'changes-requested',
      head,
      mergeCommit: null,
      byBoxxy: false,
      sentBack: { head, findings },
    }),
  });

  const input = build.input({
    item: buildMockV1ItemView({ acceptance: [] }),
    attempt: buildMockV1AttemptRow().id,
    history: order === 0 ? [merge] : [review, merge],
    retries: [],
    pullRequests: [],
    shipped: [],
    session: null,
  });

  expect(input).toMatchObject({ sentBack: { from: 'owner', head, findings } });
});

test('it gives a build no owner send-back once a passed review follows the merge that sent it back', () => {
  const head = brandSchemas.commitSha.parse('e83c5163316f89bfbde7d9ab23ca2e25604af290');

  const history = [
    buildMockSettledAttemptRow({
      phase: 'merge',
      outcome: 'changes-requested',
      state: 'failed',
      endedAt: 1000,
      closeOut: buildMockMergeCloseOut({
        outcome: 'changes-requested',
        head,
        mergeCommit: null,
        byBoxxy: false,
        sentBack: { head, findings: 'Fix the rule.' },
      }),
    }),
    buildMockSettledAttemptRow({
      phase: 'review',
      outcome: 'passed',
      endedAt: 2000,
      closeOut: {
        round: 2,
        cause: 'rework',
        reading: buildMockGateReading({ status: 'passed', head }),
        unrelatedLines: null,
      },
    }),
  ];

  const input = build.input({
    item: buildMockV1ItemView({ acceptance: [] }),
    attempt: buildMockV1AttemptRow().id,
    history,
    retries: [],
    pullRequests: [],
    shipped: [],
    session: null,
  });

  expect(input).toMatchObject({ sentBack: null });
});

test('it files a bug open item as an untriaged idea that names the builder kind last', () => {
  const settlement = build.settle({
    repos: new Set(),
    attempt: buildMockV1AttemptRow(),
    item: buildMockV1ItemView(),
    closeOut: {
      result: { kind: 'abandoned', reason: 'out of time' },
      criteria: [],
      openItems: [{ kind: 'core.bug', title: 'Retry loops', body: 'It never stops.' }],
      friction: [],
      frictionDropped: 0,
    },
    now: brandSchemas.instant.parse(1000),
  });

  expect(settlement.effects).toStrictEqual([
    {
      kind: 'file-item',
      item: {
        kind: brandSchemas.itemKindName.parse('core.idea'),
        title: 'Retry loops',
        body: 'It never stops.\n\nThe build that found this suggested the kind `core.bug`.',
      },
    },
  ]);
});

test('it files an untriaged open item unchanged, with no hint', () => {
  const openItem = {
    kind: brandSchemas.itemKindName.parse('core.idea'),
    title: 'Retry loops',
    body: 'It never stops.',
  };

  const settlement = build.settle({
    repos: new Set(),
    attempt: buildMockV1AttemptRow(),
    item: buildMockV1ItemView(),
    closeOut: {
      result: { kind: 'abandoned', reason: 'out of time' },
      criteria: [],
      openItems: [openItem],
      friction: [],
      frictionDropped: 0,
    },
    now: brandSchemas.instant.parse(1000),
  });

  expect(settlement.effects).toStrictEqual([{ kind: 'file-item', item: openItem }]);
});

test('it gives an open item with no body the hint alone', () => {
  const settlement = build.settle({
    repos: new Set(),
    attempt: buildMockV1AttemptRow(),
    item: buildMockV1ItemView(),
    closeOut: {
      result: { kind: 'abandoned', reason: 'out of time' },
      criteria: [],
      openItems: [{ kind: 'core.bug', title: 'Retry loops', body: '' }],
      friction: [],
      frictionDropped: 0,
    },
    now: brandSchemas.instant.parse(1000),
  });

  expect(settlement.effects).toStrictEqual([
    {
      kind: 'file-item',
      item: {
        kind: brandSchemas.itemKindName.parse('core.idea'),
        title: 'Retry loops',
        body: 'The build that found this suggested the kind `core.bug`.',
      },
    },
  ]);
});

test('it files an open item that names a managed repo in that repo, untriaged', () => {
  const settlement = build.settle({
    repos: new Set([
      brandSchemas.repoName.parse('acme/widgets'),
      brandSchemas.repoName.parse('acme/gadgets'),
    ]),
    attempt: buildMockV1AttemptRow(),
    item: buildMockV1ItemView({ repo: brandSchemas.repoName.parse('acme/widgets') }),
    closeOut: {
      result: { kind: 'blocked', reason: 'Waiting on a fix' },
      criteria: [],
      openItems: [
        {
          kind: 'core.issue',
          title: 'Fix the parser',
          body: 'It drops a field',
          repo: brandSchemas.repoName.parse('acme/gadgets'),
        },
      ],
      friction: [],
      frictionDropped: 0,
    },
    now: brandSchemas.instant.parse(1000),
  });

  expect(settlement.effects).toStrictEqual([
    {
      kind: 'file-item',
      item: {
        kind: brandSchemas.itemKindName.parse('core.idea'),
        title: 'Fix the parser',
        body: 'It drops a field\n\nThe build that found this suggested the kind `core.issue`.',
        repo: brandSchemas.repoName.parse('acme/gadgets'),
      },
    },
  ]);
});

test('it files an open item under the managed name when it names that repo in another case', () => {
  const settlement = build.settle({
    repos: new Set([
      brandSchemas.repoName.parse('acme/widgets'),
      brandSchemas.repoName.parse('acme/gadgets'),
    ]),
    attempt: buildMockV1AttemptRow(),
    item: buildMockV1ItemView({ repo: brandSchemas.repoName.parse('acme/widgets') }),
    closeOut: {
      result: { kind: 'blocked', reason: 'Waiting on a fix' },
      criteria: [],
      openItems: [
        {
          kind: 'core.issue',
          title: 'Fix the parser',
          body: 'It drops a field',
          repo: brandSchemas.repoName.parse('Acme/Gadgets'),
        },
      ],
      friction: [],
      frictionDropped: 0,
    },
    now: brandSchemas.instant.parse(1000),
  });

  expect(settlement.effects).toStrictEqual([
    {
      kind: 'file-item',
      item: {
        kind: brandSchemas.itemKindName.parse('core.idea'),
        title: 'Fix the parser',
        body: 'It drops a field\n\nThe build that found this suggested the kind `core.issue`.',
        repo: brandSchemas.repoName.parse('acme/gadgets'),
      },
    },
  ]);
});

test('it files an open item that names an unmanaged repo in the own repo, and names that repo in the body', () => {
  const settlement = build.settle({
    repos: new Set([
      brandSchemas.repoName.parse('acme/widgets'),
      brandSchemas.repoName.parse('acme/gadgets'),
    ]),
    attempt: buildMockV1AttemptRow(),
    item: buildMockV1ItemView({ repo: brandSchemas.repoName.parse('acme/widgets') }),
    closeOut: {
      result: { kind: 'blocked', reason: 'Waiting on a fix' },
      criteria: [],
      openItems: [
        {
          kind: 'core.issue',
          title: 'Fix the parser',
          body: 'It drops a field',
          repo: brandSchemas.repoName.parse('other/gizmos'),
        },
      ],
      friction: [],
      frictionDropped: 0,
    },
    now: brandSchemas.instant.parse(1000),
  });

  expect(settlement.effects).toStrictEqual([
    {
      kind: 'file-item',
      item: {
        kind: brandSchemas.itemKindName.parse('core.idea'),
        title: 'Fix the parser',
        body: "It drops a field\n\nThe build that found this says the fix belongs in `other/gizmos`, which boxxy doesn't manage.\n\nThe build that found this suggested the kind `core.issue`.",
      },
    },
  ]);
});

test('it names the unmanaged repo when the open item is untriaged already, and its body is empty', () => {
  const settlement = build.settle({
    repos: new Set([
      brandSchemas.repoName.parse('acme/widgets'),
      brandSchemas.repoName.parse('acme/gadgets'),
    ]),
    attempt: buildMockV1AttemptRow(),
    item: buildMockV1ItemView({ repo: brandSchemas.repoName.parse('acme/widgets') }),
    closeOut: {
      result: { kind: 'blocked', reason: 'Waiting on a fix' },
      criteria: [],
      openItems: [
        {
          kind: 'core.idea',
          title: 'Fix the parser',
          body: '',
          repo: brandSchemas.repoName.parse('other/gizmos'),
        },
      ],
      friction: [],
      frictionDropped: 0,
    },
    now: brandSchemas.instant.parse(1000),
  });

  expect(settlement.effects).toStrictEqual([
    {
      kind: 'file-item',
      item: {
        kind: brandSchemas.itemKindName.parse('core.idea'),
        title: 'Fix the parser',
        body: "The build that found this says the fix belongs in `other/gizmos`, which boxxy doesn't manage.",
      },
    },
  ]);
});

test('it files an open item that names the own repo as one that names none', () => {
  const settlement = build.settle({
    repos: new Set([
      brandSchemas.repoName.parse('acme/widgets'),
      brandSchemas.repoName.parse('acme/gadgets'),
    ]),
    attempt: buildMockV1AttemptRow(),
    item: buildMockV1ItemView({ repo: brandSchemas.repoName.parse('acme/widgets') }),
    closeOut: {
      result: { kind: 'blocked', reason: 'Waiting on a fix' },
      criteria: [],
      openItems: [
        {
          kind: 'core.issue',
          title: 'Fix the parser',
          body: 'It drops a field',
          repo: brandSchemas.repoName.parse('acme/widgets'),
        },
      ],
      friction: [],
      frictionDropped: 0,
    },
    now: brandSchemas.instant.parse(1000),
  });

  expect(settlement.effects).toStrictEqual([
    {
      kind: 'file-item',
      item: {
        kind: brandSchemas.itemKindName.parse('core.idea'),
        title: 'Fix the parser',
        body: 'It drops a field\n\nThe build that found this suggested the kind `core.issue`.',
      },
    },
  ]);
});

test('it files an open item that names the own repo in another case as one that names none', () => {
  const settlement = build.settle({
    repos: new Set([
      brandSchemas.repoName.parse('acme/widgets'),
      brandSchemas.repoName.parse('acme/gadgets'),
    ]),
    attempt: buildMockV1AttemptRow(),
    item: buildMockV1ItemView({ repo: brandSchemas.repoName.parse('acme/widgets') }),
    closeOut: {
      result: { kind: 'blocked', reason: 'Waiting on a fix' },
      criteria: [],
      openItems: [
        {
          kind: 'core.issue',
          title: 'Fix the parser',
          body: 'It drops a field',
          repo: brandSchemas.repoName.parse('ACME/Widgets'),
        },
      ],
      friction: [],
      frictionDropped: 0,
    },
    now: brandSchemas.instant.parse(1000),
  });

  expect(settlement.effects).toStrictEqual([
    {
      kind: 'file-item',
      item: {
        kind: brandSchemas.itemKindName.parse('core.idea'),
        title: 'Fix the parser',
        body: 'It drops a field\n\nThe build that found this suggested the kind `core.issue`.',
      },
    },
  ]);
});

test('it accepts a close-out whose open item names any repo, and keeps the repo', () => {
  const item = buildMockV1ItemView({ repo: brandSchemas.repoName.parse('acme/widgets') });
  const row = buildMockEvidenceRow();

  const raw = {
    result: { kind: 'blocked', reason: 'Waiting on a fix' },
    criteria: [],
    openItems: [{ kind: 'core.issue', title: 'Fix the parser', body: '', repo: 'other/gizmos' }],
    friction: [],
  };

  const parsed: unknown = build.closeOut.parse(raw, {
    item,
    attempt: row.attempt,
    evidence: [row],
    head: null,
    world: {
      items: new Set([item.id]),
      kinds: new Set([brandSchemas.itemKindName.parse('core.issue')]),
      relationTypes: new Set(),
      criterionTags: new Set(),
      acceptedSteps: new Map(),
    },
    input: null,
  });

  expect(parsed).toStrictEqual({
    kind: 'valid',
    closeOut: {
      result: { kind: 'blocked', reason: 'Waiting on a fix' },
      criteria: [],
      openItems: [{ kind: 'core.issue', title: 'Fix the parser', body: '', repo: 'other/gizmos' }],
      friction: [],
      frictionDropped: 0,
    },
  });
});

test('it advertises repo on an open item in its JSON schema', () => {
  expect(JSON.stringify(build.closeOut.jsonSchema)).toContain('"repo":');
});
