import { expect, test } from 'bun:test';
import { brandSchemas } from '@boxxy/model';
import type { DerivedState } from '@boxxy/model';
import { buildMockAttemptTranscriptRow } from '@boxxy/model/test-utils/build-mock-attempt-transcript-row';
import { buildMockEvidenceRow } from '@boxxy/model/test-utils/build-mock-evidence-row';
import { buildMockItemDetailRows } from '@boxxy/model/test-utils/build-mock-item-detail-rows';
import { buildMockNoteRow } from '@boxxy/model/test-utils/build-mock-note-row';
import { buildMockRelationRow } from '@boxxy/model/test-utils/build-mock-relation-row';
import { buildMockV1AttemptRow } from '@boxxy/model/test-utils/build-mock-v1-attempt-row';
import { buildMockV1PullRequestRow } from '@boxxy/model/test-utils/build-mock-v1-pull-request-row';
import { buildItemDetail } from './build-item-detail.ts';

test('#buildItemDetail lists the latest 3 attempts, newest first, and counts them all in more', () => {
  const attempts = [1, 2, 3, 4, 5].map((number) =>
    buildMockV1AttemptRow({ number, claimedAt: brandSchemas.instant.parse(number * 1000) }),
  );

  const detail = buildItemDetail(buildMockItemDetailRows({ attempts }), []);

  expect([detail.attempts.map((attempt) => attempt.number), detail.more.attempts]).toStrictEqual([
    [5, 4, 3],
    5,
  ]);
});

test('#buildItemDetail keeps the newest of attempts claimed at one time in the latest 3', () => {
  const claimedAt = brandSchemas.instant.parse(1000);

  const ids = [
    '0192f6c0-0000-7000-8000-000000000002',
    '0192f6c0-0000-7000-8000-000000000003',
    '0192f6c0-0000-7000-8000-000000000004',
    '0192f6c0-0000-7000-8000-000000000001',
  ];

  const attempts = ids.map((id, index) =>
    buildMockV1AttemptRow({ id: brandSchemas.attemptId.parse(id), number: index + 1, claimedAt }),
  );

  const detail = buildItemDetail(buildMockItemDetailRows({ attempts }), []);

  expect(detail.attempts.map((attempt) => attempt.number)).toStrictEqual([4, 3, 2]);
});

test('#buildItemDetail lists every attempt, newest first, for the attempts name', () => {
  const attempts = [1, 2, 3, 4, 5].map((number) =>
    buildMockV1AttemptRow({ number, claimedAt: brandSchemas.instant.parse(number * 1000) }),
  );

  const detail = buildItemDetail(buildMockItemDetailRows({ attempts }), ['attempts']);
  const numbers = detail.attempts.map((attempt) => attempt.number);

  expect([numbers, 'attempts' in detail.more]).toStrictEqual([[5, 4, 3, 2, 1], false]);
});

test('#buildItemDetail gives each attempt its times as ISO strings', () => {
  const attempt = buildMockV1AttemptRow({
    claimedAt: brandSchemas.instant.parse(1000),
    startedAt: brandSchemas.instant.parse(2000),
    endedAt: brandSchemas.instant.parse(3000),
  });

  const detail = buildItemDetail(buildMockItemDetailRows({ attempts: [attempt] }), []);

  expect(detail.attempts.map((row) => [row.claimedAt, row.startedAt, row.endedAt])).toStrictEqual([
    ['1970-01-01T00:00:01.000Z', '1970-01-01T00:00:02.000Z', '1970-01-01T00:00:03.000Z'],
  ]);
});

test('#buildItemDetail gives each attempt its transcript with the save time as an ISO string', () => {
  const saved = buildMockV1AttemptRow({ number: 1 });
  const pending = buildMockV1AttemptRow({ number: 2 });

  const transcript = buildMockAttemptTranscriptRow({
    attempt: saved.id,
    bytes: 2048,
    rows: 10,
    savedAt: brandSchemas.instant.parse(4000),
  });

  const rows = buildMockItemDetailRows({ attempts: [saved, pending], transcripts: [transcript] });
  const detail = buildItemDetail(rows, []);

  expect(detail.attempts.map((row) => row.transcript)).toStrictEqual([
    null,
    {
      state: 'saved',
      bytes: 2048,
      rows: 10,
      savedAt: '1970-01-01T00:00:04.000Z',
    },
  ]);
});

test('#buildItemDetail gives a time of null for an attempt that has not started or ended', () => {
  const attempt = buildMockV1AttemptRow({ startedAt: null, endedAt: null });
  const detail = buildItemDetail(buildMockItemDetailRows({ attempts: [attempt] }), []);

  expect(detail.attempts.map((row) => [row.startedAt, row.endedAt])).toStrictEqual([[null, null]]);
});

test('#buildItemDetail leaves out the session, runner, pool and mode of an attempt unless asked', () => {
  const attempt = buildMockV1AttemptRow({ number: 1 });
  const rows = buildMockItemDetailRows({ attempts: [attempt] });
  const short = buildItemDetail(rows, []);
  const full = buildItemDetail(rows, ['session']);

  expect([
    'atcSession' in (short.attempts[0] ?? {}),
    full.attempts.map((row) => [row.atcSession, row.runner, row.pool, row.mode]),
  ]).toStrictEqual([false, [[attempt.atcSession, attempt.runner, attempt.pool, attempt.mode]]]);
});

test.each([
  [
    'a problem',
    { code: 'host_unavailable', problem: 'econnrefused', message: 'the imp broker refused' },
    'host_unavailable (econnrefused): the imp broker refused',
  ],
  [
    'no problem',
    { code: 'unknown_target', problem: null, message: 'no such target' },
    'unknown_target: no such target',
  ],
  [
    'a message over several lines',
    { code: 'unknown_target', problem: null, message: 'no such\r\ntarget\n\nhere' },
    'unknown_target: no such target here',
  ],
])(
  '#buildItemDetail formats the refusal of an attempt with %s as one line',
  (_title, refusal, line) => {
    const attempt = buildMockV1AttemptRow({ state: 'failed', failure: 'spawn-refused', refusal });
    const detail = buildItemDetail(buildMockItemDetailRows({ attempts: [attempt] }), []);

    expect(detail.attempts.map((row) => row.refusal)).toStrictEqual([line]);
  },
);

test('#buildItemDetail gives a refusal of null for an attempt with none', () => {
  const attempt = buildMockV1AttemptRow({ refusal: null });
  const detail = buildItemDetail(buildMockItemDetailRows({ attempts: [attempt] }), []);

  expect(detail.attempts.map((row) => row.refusal)).toStrictEqual([null]);
});

test.each<[string, DerivedState, { at: string; text: string } | null]>([
  [
    'held',
    { state: 'held', reason: 'still a draft' },
    { at: '1970-01-01T00:00:01.000Z', text: 'Ask first.' },
  ],
  [
    'waiting',
    { state: 'waiting', reason: 'pull request open' },
    { at: '1970-01-01T00:00:01.000Z', text: 'Ask first.' },
  ],
  ['blocked', { state: 'blocked' }, { at: '1970-01-01T00:00:01.000Z', text: 'Ask first.' }],
  ['idea', { state: 'idea' }, null],
  ['ready', { state: 'ready' }, null],
  ['running', { state: 'running' }, null],
  ['done', { state: 'done' }, null],
  ['archived', { state: 'archived' }, null],
])('#buildItemDetail sets the latest note of a %s item', (_title, derived, expected) => {
  const note = buildMockNoteRow({ text: 'Ask first.', at: brandSchemas.instant.parse(1000) });

  const rows = buildMockItemDetailRows({
    item: { derived, filedAt: brandSchemas.instant.parse(2000) },
    notes: [note],
  });

  expect(buildItemDetail(rows, [])).toStrictEqual({
    item: {
      ref: rows.item.ref,
      id: rows.item.id,
      title: rows.item.title,
      kind: rows.item.kind,
      repo: rows.item.repo,
      reason: null,
      ...derived,
      position: 'build, round 1',
      filedAt: '1970-01-01T00:00:02.000Z',
      labels: [],
      closedAt: null,
      latestNote: expected,
    },
    attempts: [],
    pullRequests: [],
    more: { acceptance: 1, notes: 1, evidence: 0, revisions: 0, relations: 0, attempts: 0 },
  });
});

test('#buildItemDetail gives a latest note of null for a held item with no notes', () => {
  const rows = buildMockItemDetailRows({ item: { derived: { state: 'held', reason: 'draft' } } });

  expect(buildItemDetail(rows, []).item.latestNote).toBeNull();
});

test('#buildItemDetail picks the note with the highest sequence as the latest', () => {
  const notes = [
    buildMockNoteRow({ seq: 2, text: 'Second.', at: brandSchemas.instant.parse(2000) }),
    buildMockNoteRow({ seq: 3, text: 'Third.', at: brandSchemas.instant.parse(3000) }),
    buildMockNoteRow({ seq: 1, text: 'First.', at: brandSchemas.instant.parse(1000) }),
  ];

  const rows = buildMockItemDetailRows({ item: { derived: { state: 'blocked' } }, notes });

  expect(buildItemDetail(rows, []).item.latestNote).toStrictEqual({
    at: '1970-01-01T00:00:03.000Z',
    text: 'Third.',
  });
});

test.each([
  ['200 characters', 'a'.repeat(200), 'a'.repeat(200)],
  ['201 characters', 'a'.repeat(201), `${'a'.repeat(200)}…`],
  ['an emoji at the cut', `${'a'.repeat(199)}😀b`, `${'a'.repeat(199)}😀…`],
])(
  '#buildItemDetail cuts a note of %s to 200 with an ellipsis only when it is cut',
  (_title, text, shown) => {
    const rows = buildMockItemDetailRows({
      item: { derived: { state: 'blocked' } },
      notes: [buildMockNoteRow({ text })],
    });

    expect(buildItemDetail(rows, []).item.latestNote?.text).toBe(shown);
  },
);

test('#buildItemDetail counts every part that it leaves out in more', () => {
  const rows = buildMockItemDetailRows({
    notes: [buildMockNoteRow({ seq: 1 }), buildMockNoteRow({ seq: 2 })],
    evidence: [buildMockEvidenceRow()],
    relations: [buildMockRelationRow(), buildMockRelationRow(), buildMockRelationRow()],
    revisions: [
      { seq: 1, at: brandSchemas.instant.parse(1000), actor: 'boxxy:owner:local', changed: [] },
    ],
    attempts: [buildMockV1AttemptRow(), buildMockV1AttemptRow()],
  });

  expect(buildItemDetail(rows, []).more).toStrictEqual({
    acceptance: 1,
    notes: 2,
    evidence: 1,
    revisions: 1,
    relations: 3,
    attempts: 2,
  });
});

test.each(['acceptance', 'notes', 'evidence', 'revisions', 'relations'] as const)(
  '#buildItemDetail drops %s from more when the caller names it',
  (name) => {
    const detail = buildItemDetail(buildMockItemDetailRows(), [name]);

    expect(Object.keys(detail.more)).not.toContain(name);
  },
);

test.each(['notes', 'evidence', 'revisions', 'relations'] as const)(
  '#buildItemDetail adds the list %s only when the caller names it',
  (name) => {
    const rows = buildMockItemDetailRows();
    const without = name in buildItemDetail(rows, []);
    const withName = name in buildItemDetail(rows, [name]);

    expect([without, withName]).toStrictEqual([false, true]);
  },
);

test('#buildItemDetail adds the outcome and the acceptance lines to the item for their names', () => {
  const rows = buildMockItemDetailRows({ item: { outcome: 'The theme follows.' } });
  const short = buildItemDetail(rows, []).item;
  const full = buildItemDetail(rows, ['outcome', 'acceptance']).item;

  expect([
    'outcome' in short,
    'acceptance' in short,
    full.outcome,
    full.acceptance?.length,
  ]).toStrictEqual([false, false, 'The theme follows.', 1]);
});

test('#buildItemDetail adds the body only for the body name', () => {
  const rows = buildMockItemDetailRows({ item: { body: 'The body.' } });
  const short = buildItemDetail(rows, []).item;
  const full = buildItemDetail(rows, ['body']).item;

  expect(['body' in short, full.body]).toStrictEqual([false, 'The body.']);
});

test('#buildItemDetail returns the url and state of a pull request, and the whole row with evidence', () => {
  const pullRequest = buildMockV1PullRequestRow({
    repo: brandSchemas.repoName.parse('example/app'),
    number: 7,
    state: 'merged',
    checkedAt: brandSchemas.instant.parse(1000),
  });

  const rows = buildMockItemDetailRows({ pullRequests: [pullRequest] });
  const short = buildItemDetail(rows, []).pullRequests;
  const full = buildItemDetail(rows, ['evidence']).pullRequests;

  expect([short, full]).toStrictEqual([
    [{ url: 'https://github.com/example/app/pull/7', state: 'merged' }],
    [
      {
        url: 'https://github.com/example/app/pull/7',
        state: 'merged',
        repo: pullRequest.repo,
        number: 7,
        attempt: pullRequest.attempt,
        githubId: pullRequest.githubId,
        mergedAt: null,
        mergeCommit: null,
        checkedAt: '1970-01-01T00:00:01.000Z',
      },
    ],
  ]);
});

test('#buildItemDetail gives each included part its times as ISO strings', () => {
  const rows = buildMockItemDetailRows({
    item: { filedAt: brandSchemas.instant.parse(1000), closedAt: brandSchemas.instant.parse(5000) },
    notes: [buildMockNoteRow({ at: brandSchemas.instant.parse(2000) })],
    evidence: [buildMockEvidenceRow({ at: brandSchemas.instant.parse(3000) })],
    relations: [
      buildMockRelationRow({
        addedAt: brandSchemas.instant.parse(1000),
        removedAt: brandSchemas.instant.parse(4000),
      }),
    ],
    revisions: [
      { seq: 1, at: brandSchemas.instant.parse(6000), actor: 'boxxy:owner:local', changed: [] },
    ],
  });

  const detail = buildItemDetail(rows, ['notes', 'evidence', 'relations', 'revisions']);

  expect([
    detail.item.filedAt,
    detail.item.closedAt,
    detail.notes?.map((note) => note.at),
    detail.evidence?.map((row) => row.at),
    detail.relations?.map((relation) => [relation.addedAt, relation.removedAt]),
    detail.revisions?.map((revision) => revision.at),
  ]).toStrictEqual([
    '1970-01-01T00:00:01.000Z',
    '1970-01-01T00:00:05.000Z',
    ['1970-01-01T00:00:02.000Z'],
    ['1970-01-01T00:00:03.000Z'],
    [['1970-01-01T00:00:01.000Z', '1970-01-01T00:00:04.000Z']],
    ['1970-01-01T00:00:06.000Z'],
  ]);
});

test('#buildItemDetail adds the stored state of the item and every attempt, oldest first, for the record name', () => {
  const attempts = [1, 2].map((number) =>
    buildMockV1AttemptRow({
      number,
      round: 1,
      claimedAt: brandSchemas.instant.parse(number * 1000),
    }),
  );

  const rows = buildMockItemDetailRows({
    item: { derived: { state: 'ready' }, labels: ['ui'] },
    attempts,
  });

  const short = buildItemDetail(rows, []);
  const full = buildItemDetail(rows, ['record']);

  expect([
    'record' in short,
    full.record?.derived,
    full.record?.labels,
    full.record?.attempts.map((attempt) => [attempt.number, attempt.round, attempt.claimedAt]),
  ]).toStrictEqual([
    false,
    { state: 'ready' },
    ['ui'],
    [
      [1, 1, '1970-01-01T00:00:01.000Z'],
      [2, 1, '1970-01-01T00:00:02.000Z'],
    ],
  ]);
});
