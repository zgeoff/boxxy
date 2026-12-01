import { expect, test } from 'bun:test';
import type { JobStep, MergeCloseOut, MergeObservation, SignoffVerdict } from '@boxxy/model';
import { brandSchemas, toJSONValue } from '@boxxy/model';
import { buildMockMergeCloseOut } from '@boxxy/model/test-utils/build-mock-merge-close-out';
import { buildMockMergeObservation } from '@boxxy/model/test-utils/build-mock-merge-observation';
import { decideMerge } from './decide-merge.ts';
import type { DecideMergeInput } from './types.ts';

function setupTest() {
  const head = brandSchemas.commitSha.parse('e83c5163316f89bfbde7d9ab23ca2e25604af290');

  return {
    head,
    otherHead: brandSchemas.commitSha.parse('0123456789abcdef0123456789abcdef01234567'),
    approve: { head, verdict: 'approve', findings: null, lever: 812 } satisfies SignoffVerdict,
    sendBack: {
      head,
      verdict: 'send-back',
      findings: 'Reword it.',
      lever: 813,
    } satisfies SignoffVerdict,
    matched: { rules: ['skills'], paths: ['testing/SKILL.md'], truncated: false },

    // an open, ready pull request at `head` that changes a path the `skills` rule covers
    observe: (overrides: Partial<MergeObservation> = {}) =>
      buildMockMergeObservation({
        head,
        changedPaths: { kind: 'read', head, paths: ['testing/SKILL.md', 'README.md'] },
        ...overrides,
      }),
    finished: (observed: MergeObservation, fields: Partial<MergeCloseOut>): JobStep => ({
      kind: 'finish',
      closeOut: toJSONValue(
        buildMockMergeCloseOut({
          head: observed.head,
          required: ['pr / checks'],
          mergeCommit: null,
          byBoxxy: false,
          verify: observed.verify,
          ...fields,
        }),
      ),
    }),

    // the rules require `pr / checks` and merge with a squash; nothing has been asked yet
    decide: (input: Partial<DecideMergeInput>) =>
      decideMerge({
        observed: buildMockMergeObservation(),
        rules: {
          method: 'squash',
          checks: ['pr / checks'],
          signoff: [{ name: 'skills', paths: ['**/SKILL.md'], repos: null }],
        },
        acceptanceChecks: [],
        deadlinePassed: false,
        acted: null,
        now: brandSchemas.instant.parse(1_900_000_000_000),
        actRetryMinutes: 5,
        ...input,
      }),
  };
}

test.each([
  [{ state: 'unreadable', problem: 'no-pull-request' } as const, 'the item has no pull request'],
  [
    {
      state: 'unreadable',
      problem: 'pull-request-not-found',
      pullRequest: {
        repo: brandSchemas.repoName.parse('acme/lamps'),
        number: 7,
      },
    } as const,
    'the forge holds no pull request acme/lamps#7',
  ],
  [
    {
      state: 'unreadable',
      problem: 'no-commit',
      pullRequest: {
        repo: brandSchemas.repoName.parse('acme/lamps'),
        number: 7,
      },
    } as const,
    'the pull request acme/lamps#7 has no commit',
  ],
])('it finishes blocked with the reason for an unreadable merge: %o', (observed, reason) => {
  const ctx = setupTest();

  expect(ctx.decide({ observed })).toStrictEqual({
    kind: 'finish',
    closeOut: toJSONValue(
      buildMockMergeCloseOut({
        outcome: 'blocked',
        head: null,
        required: [],
        failed: [],
        cause: null,
        mergeCommit: null,
        reason,
        byBoxxy: false,
        verify: null,
      }),
    ),
  });
});

test('it finishes merged, not by boxxy, for a pull request that someone else merged', () => {
  const ctx = setupTest();
  const mergeCommit = brandSchemas.commitSha.parse('ffeeddccbbaa99887766554433221100ffeeddcc');
  const observed = buildMockMergeObservation({ state: 'merged', mergeCommit });

  expect(ctx.decide({ observed })).toStrictEqual({
    kind: 'finish',
    closeOut: toJSONValue(
      buildMockMergeCloseOut({
        outcome: 'merged',
        head: observed.head,
        required: ['pr / checks'],
        failed: [],
        cause: null,
        mergeCommit,
        reason: null,
        byBoxxy: false,
        verify: observed.verify,
      }),
    ),
  });
});

test('it finishes merged by boxxy when boxxy asked to merge the head that merged', () => {
  const ctx = setupTest();
  const mergeCommit = brandSchemas.commitSha.parse('ffeeddccbbaa99887766554433221100ffeeddcc');
  const observed = buildMockMergeObservation({ state: 'merged', mergeCommit });

  const step = ctx.decide({
    observed,
    acted: {
      at: brandSchemas.instant.parse(1000),
      head: observed.head,
      answer: null,
    },
    now: brandSchemas.instant.parse(61_000),
  });

  expect(step).toStrictEqual({
    kind: 'finish',
    closeOut: toJSONValue(
      buildMockMergeCloseOut({
        outcome: 'merged',
        head: observed.head,
        required: ['pr / checks'],
        failed: [],
        cause: null,
        mergeCommit,
        reason: null,
        byBoxxy: true,
        verify: observed.verify,
      }),
    ),
  });
});

test('it finishes closed for a pull request closed with no merge', () => {
  const ctx = setupTest();
  const observed = buildMockMergeObservation({ state: 'closed' });

  expect(ctx.decide({ observed })).toStrictEqual({
    kind: 'finish',
    closeOut: toJSONValue(
      buildMockMergeCloseOut({
        outcome: 'closed',
        head: observed.head,
        required: ['pr / checks'],
        failed: [],
        cause: null,
        mergeCommit: null,
        reason: null,
        byBoxxy: false,
        verify: observed.verify,
      }),
    ),
  });
});

test.each([
  ['passed at another head', 'passed', '0b1d2c3a4f5e6d7c8b9a0f1e2d3c4b5a69788776'],
  ['was blocked at the head', 'blocked', null],
] as const)('it finishes stale when the latest review %s', (_case, status, otherHead) => {
  const ctx = setupTest();
  const head = brandSchemas.commitSha.parse('e83c5163316f89bfbde7d9ab23ca2e25604af290');

  const observed = buildMockMergeObservation({
    head,
    review: {
      head: brandSchemas.commitSha.parse(otherHead ?? head),
      status,
      attempt: brandSchemas.attemptId.parse('0190a6f4-0000-7000-8000-000000000042'),
    },
  });

  expect(ctx.decide({ observed })).toStrictEqual({
    kind: 'finish',
    closeOut: toJSONValue(
      buildMockMergeCloseOut({
        outcome: 'stale',
        head,
        required: ['pr / checks'],
        failed: [],
        cause: null,
        mergeCommit: null,
        reason: null,
        byBoxxy: false,
        verify: observed.verify,
      }),
    ),
  });
});

test('it finishes stale for an item with no settled review', () => {
  const ctx = setupTest();
  const observed = buildMockMergeObservation({ review: null });

  expect(ctx.decide({ observed })).toStrictEqual({
    kind: 'finish',
    closeOut: toJSONValue(
      buildMockMergeCloseOut({
        outcome: 'stale',
        head: observed.head,
        required: ['pr / checks'],
        failed: [],
        cause: null,
        mergeCommit: null,
        reason: null,
        byBoxxy: false,
        verify: observed.verify,
      }),
    ),
  });
});

test('it finishes repair for a conflict with the base', () => {
  const ctx = setupTest();
  const observed = buildMockMergeObservation({ mergeable: 'conflict' });

  expect(ctx.decide({ observed })).toStrictEqual({
    kind: 'finish',
    closeOut: toJSONValue(
      buildMockMergeCloseOut({
        outcome: 'repair',
        head: observed.head,
        required: ['pr / checks'],
        failed: [],
        cause: 'conflict',
        mergeCommit: null,
        reason: null,
        byBoxxy: false,
        verify: observed.verify,
      }),
    ),
  });
});

test('it finishes repair with the red checks when a check the base branch requires failed', () => {
  const ctx = setupTest();

  const observed = buildMockMergeObservation({
    baseRequired: ['build'],
    checks: new Map([
      ['pr / checks', 'success'],
      ['build', 'failure'],
    ]),
  });

  expect(ctx.decide({ observed })).toStrictEqual({
    kind: 'finish',
    closeOut: toJSONValue(
      buildMockMergeCloseOut({
        outcome: 'repair',
        head: observed.head,
        required: ['pr / checks', 'build'],
        failed: ['build'],
        cause: 'checks-red',
        mergeCommit: null,
        reason: null,
        byBoxxy: false,
        verify: observed.verify,
      }),
    ),
  });
});

test.each([
  ['pending', new Map([['pr / checks', 'pending']] as const)],
  ['skipped', new Map([['pr / checks', 'other']] as const)],
  ['missing', new Map()],
])('it waits within the time limit while a required check is %s', (_state, checks) => {
  const ctx = setupTest();

  expect(ctx.decide({ observed: buildMockMergeObservation({ checks }) })).toStrictEqual({
    kind: 'wait',
    reason: 'checks pending',
    pending: ['pr / checks'],
  });
});

test('it waits within the time limit while the mergeable state is unknown', () => {
  const ctx = setupTest();

  expect(
    ctx.decide({
      observed: buildMockMergeObservation({ mergeable: 'unknown' }),
    }),
  ).toStrictEqual({
    kind: 'wait',
    reason: 'mergeable state unknown',
    pending: [],
  });
});

test('it finishes stalled while a required check is pending past the time limit', () => {
  const ctx = setupTest();

  const observed = buildMockMergeObservation({
    checks: new Map([['pr / checks', 'pending']]),
  });

  expect(ctx.decide({ observed, deadlinePassed: true })).toStrictEqual({
    kind: 'finish',
    closeOut: toJSONValue(
      buildMockMergeCloseOut({
        outcome: 'stalled',
        head: observed.head,
        required: ['pr / checks'],
        failed: [],
        cause: null,
        mergeCommit: null,
        reason: null,
        byBoxxy: false,
        verify: observed.verify,
      }),
    ),
  });
});

test.each([
  ['verified', ['verify / gate'], ['pr / checks', 'verify / gate']],
  ['incomplete', ['verify / gate'], ['pr / checks', 'verify / gate']],
  ['not-covered', ['verify / gate'], ['pr / checks', 'verify / gate']],
  ['not-covered', [], ['pr / checks']],
] as const)(
  'it asks to merge a reviewed head with every required check green and a verify reading of %s, with required checks %j',
  (status, baseRequired, required) => {
    const ctx = setupTest();
    const head = brandSchemas.commitSha.parse('e83c5163316f89bfbde7d9ab23ca2e25604af290');
    const verify = status === 'not-covered' ? { status, head } : { status, head, features: [] };

    const observed = buildMockMergeObservation({
      head,
      verify,
      baseRequired: [...baseRequired],
      checks: new Map(required.map((name) => [name, 'success'] as const)),
    });

    expect(ctx.decide({ observed })).toStrictEqual({
      kind: 'act',
      action: {
        kind: 'merge',
        unit: { members: [{ pullRequest: observed.pullRequest, head }] },
        method: 'squash',
        required: [...required],
      },
    });
  },
);

test.each([
  [
    'pending',
    new Map([
      ['pr / checks', 'success'],
      ['verify / gate', 'pending'],
    ] as const),
  ],
  ['missing', new Map([['pr / checks', 'success']] as const)],
])('it waits for a check that the base branch requires while it is %s', (_state, checks) => {
  const ctx = setupTest();

  const observed = buildMockMergeObservation({
    baseRequired: ['verify / gate'],
    checks,
  });

  expect(ctx.decide({ observed })).toStrictEqual({
    kind: 'wait',
    reason: 'checks pending',
    pending: ['verify / gate'],
  });
});

test('it finishes repair when a check that the base branch requires is red', () => {
  const ctx = setupTest();

  const observed = buildMockMergeObservation({
    baseRequired: ['verify / gate'],
    checks: new Map([
      ['pr / checks', 'success'],
      ['verify / gate', 'failure'],
    ]),
  });

  expect(ctx.decide({ observed })).toStrictEqual({
    kind: 'finish',
    closeOut: toJSONValue(
      buildMockMergeCloseOut({
        outcome: 'repair',
        head: observed.head,
        required: ['pr / checks', 'verify / gate'],
        failed: ['verify / gate'],
        cause: 'checks-red',
        mergeCommit: null,
        reason: null,
        byBoxxy: false,
        verify: observed.verify,
      }),
    ),
  });
});

test.each([
  [
    'pending',
    new Map([
      ['pr / checks', 'success'],
      ['ci / vm-boot', 'pending'],
    ] as const),
  ],
  ['missing', new Map([['pr / checks', 'success']] as const)],
])('it waits for a check that an acceptance line names while it is %s', (_state, checks) => {
  const ctx = setupTest();
  const observed = buildMockMergeObservation({ checks });

  expect(ctx.decide({ observed, acceptanceChecks: ['ci / vm-boot'] })).toStrictEqual({
    kind: 'wait',
    reason: 'checks pending',
    pending: ['ci / vm-boot'],
  });
});

test('it finishes repair when a check that an acceptance line names is red', () => {
  const ctx = setupTest();

  const observed = buildMockMergeObservation({
    checks: new Map([
      ['pr / checks', 'success'],
      ['ci / vm-boot', 'failure'],
    ]),
  });

  expect(ctx.decide({ observed, acceptanceChecks: ['ci / vm-boot'] })).toStrictEqual({
    kind: 'finish',
    closeOut: toJSONValue(
      buildMockMergeCloseOut({
        outcome: 'repair',
        head: observed.head,
        required: ['pr / checks', 'ci / vm-boot'],
        failed: ['ci / vm-boot'],
        cause: 'checks-red',
        mergeCommit: null,
        reason: null,
        byBoxxy: false,
        verify: observed.verify,
      }),
    ),
  });
});

test('it finishes refused when the forge refused the merge of this clean, green head', () => {
  const ctx = setupTest();
  const observed = buildMockMergeObservation();

  const step = ctx.decide({
    observed,
    acted: {
      at: brandSchemas.instant.parse(1000),
      head: observed.head,
      answer: { kind: 'not-mergeable', reason: 'Base branch was modified' },
    },
    now: brandSchemas.instant.parse(61_000),
  });

  expect(step).toStrictEqual({
    kind: 'finish',
    closeOut: toJSONValue(
      buildMockMergeCloseOut({
        outcome: 'refused',
        head: observed.head,
        required: ['pr / checks'],
        failed: [],
        cause: null,
        mergeCommit: null,
        reason: 'Base branch was modified',
        byBoxxy: false,
        verify: observed.verify,
      }),
    ),
  });
});

test('it finishes stalled when a merge request sent at this head has no merge past the time limit', () => {
  const ctx = setupTest();
  const observed = buildMockMergeObservation();

  const step = ctx.decide({
    observed,
    acted: {
      at: brandSchemas.instant.parse(1000),
      head: observed.head,
      answer: null,
    },
    now: brandSchemas.instant.parse(61_000),
    deadlinePassed: true,
  });

  expect(step).toStrictEqual({
    kind: 'finish',
    closeOut: toJSONValue(
      buildMockMergeCloseOut({
        outcome: 'stalled',
        head: observed.head,
        required: ['pr / checks'],
        failed: [],
        cause: null,
        mergeCommit: null,
        reason: null,
        byBoxxy: false,
        verify: observed.verify,
      }),
    ),
  });
});

test('it waits when a merge request sent at this head is less than 5 minutes old', () => {
  const ctx = setupTest();
  const observed = buildMockMergeObservation();

  const step = ctx.decide({
    observed,
    acted: {
      at: brandSchemas.instant.parse(1000),
      head: observed.head,
      answer: null,
    },
    now: brandSchemas.instant.parse(1000 + 4 * 60_000),
  });

  expect(step).toStrictEqual({
    kind: 'wait',
    reason: 'merge requested',
    pending: [],
  });
});

test('it asks again to merge when a request at this head got no answer in 5 minutes', () => {
  const ctx = setupTest();
  const observed = buildMockMergeObservation();

  const step = ctx.decide({
    observed,
    acted: {
      at: brandSchemas.instant.parse(1000),
      head: observed.head,
      answer: null,
    },
    now: brandSchemas.instant.parse(1000 + 5 * 60_000),
  });

  expect(step).toStrictEqual({
    kind: 'act',
    action: {
      kind: 'merge',
      unit: {
        members: [{ pullRequest: observed.pullRequest, head: observed.head }],
      },
      method: 'squash',
      required: ['pr / checks'],
    },
  });
});

test('it asks to merge a head that moved since the last request', () => {
  const ctx = setupTest();
  const observed = buildMockMergeObservation();

  const step = ctx.decide({
    observed,
    acted: {
      at: brandSchemas.instant.parse(1000),
      head: brandSchemas.commitSha.parse('0b1d2c3a4f5e6d7c8b9a0f1e2d3c4b5a69788776'),
      answer: { kind: 'not-mergeable', reason: 'Head moved' },
    },
    now: brandSchemas.instant.parse(61_000),
  });

  expect(step).toStrictEqual({
    kind: 'act',
    action: {
      kind: 'merge',
      unit: {
        members: [{ pullRequest: observed.pullRequest, head: observed.head }],
      },
      method: 'squash',
      required: ['pr / checks'],
    },
  });
});

test('it asks to merge the head when every check is green and the verify reading is verified', () => {
  const ctx = setupTest();
  const observed = buildMockMergeObservation();

  expect(ctx.decide({ observed })).toStrictEqual({
    kind: 'act',
    action: {
      kind: 'merge',
      unit: {
        members: [{ pullRequest: observed.pullRequest, head: observed.head }],
      },
      method: 'squash',
      required: ['pr / checks'],
    },
  });
});

test('it names each required check once when the rules and the base branch both require it', () => {
  const ctx = setupTest();

  const observed = buildMockMergeObservation({
    baseRequired: ['pr / checks', 'build'],
    checks: new Map(),
  });

  expect(ctx.decide({ observed })).toStrictEqual({
    kind: 'wait',
    reason: 'checks pending',
    pending: ['pr / checks', 'build'],
  });
});

test.each([
  ['pending', new Map([['verify / gate', 'pending']] as const)],
  ['missing', new Map()],
])(
  'it waits on a check that only the base branch requires while it is %s, with an empty merge.checks',
  (_state, checks) => {
    const ctx = setupTest();

    expect(
      ctx.decide({
        rules: { method: 'squash', checks: [], signoff: [] },
        observed: buildMockMergeObservation({ baseRequired: ['verify / gate'], checks }),
      }),
    ).toStrictEqual({
      kind: 'wait',
      reason: 'checks pending',
      pending: ['verify / gate'],
    });
  },
);

test('it asks to merge a reviewed head once the base branch required checks are green, with an empty merge.checks', () => {
  const ctx = setupTest();

  const observed = buildMockMergeObservation({
    baseRequired: ['verify / gate'],
    checks: new Map([['verify / gate', 'success']] as const),
  });

  expect(
    ctx.decide({ rules: { method: 'squash', checks: [], signoff: [] }, observed }),
  ).toMatchObject({
    kind: 'act',
    action: { kind: 'merge', required: ['verify / gate'] },
  });
});

test('it asks to merge a reviewed head with no required check at all, with an empty merge.checks', () => {
  const ctx = setupTest();
  const observed = buildMockMergeObservation({ baseRequired: [], checks: new Map() });

  expect(
    ctx.decide({ rules: { method: 'squash', checks: [], signoff: [] }, observed }),
  ).toMatchObject({
    kind: 'act',
    action: { kind: 'merge', required: [] },
  });
});

test('it finishes stale with no review at the head, with no required check at all', () => {
  const ctx = setupTest();
  const observed = buildMockMergeObservation({ review: null, baseRequired: [] });

  expect(
    ctx.decide({ rules: { method: 'squash', checks: [], signoff: [] }, observed }),
  ).toMatchObject({
    kind: 'finish',
    closeOut: { outcome: 'stale', required: [] },
  });
});

test('it finishes needs-signoff for a ready pull request whose changed paths match', () => {
  const ctx = setupTest();
  const observed = ctx.observe();

  expect(ctx.decide({ observed })).toStrictEqual(
    ctx.finished(observed, { outcome: 'needs-signoff', signoff: ctx.matched }),
  );
});

test('it asks to merge a matching pull request with an approval at the head', () => {
  const ctx = setupTest();
  const observed = ctx.observe({ signoff: ctx.approve });

  expect(ctx.decide({ observed })).toMatchObject({
    kind: 'act',
    action: { kind: 'merge' },
  });
});

test('it asks to merge a pull request whose paths match no rule', () => {
  const ctx = setupTest();

  const observed = ctx.observe({
    changedPaths: { kind: 'read', head: ctx.head, paths: ['README.md'] },
  });

  expect(ctx.decide({ observed })).toMatchObject({ kind: 'act', action: { kind: 'merge' } });
});

test('it asks to merge as before when the paths were not read and there is no verdict', () => {
  const ctx = setupTest();
  const observed = ctx.observe({ changedPaths: { kind: 'not-read' } });

  expect(ctx.decide({ observed })).toMatchObject({ kind: 'act' });
});

test('it finishes needs-signoff for truncated paths that match no rule', () => {
  const ctx = setupTest();

  const observed = ctx.observe({
    changedPaths: { kind: 'truncated', head: ctx.head, paths: ['README.md'] },
  });

  expect(ctx.decide({ observed })).toStrictEqual(
    ctx.finished(observed, {
      outcome: 'needs-signoff',
      signoff: { rules: [], paths: [], truncated: true },
    }),
  );
});

test('it merges a truncated list with an approval at the head', () => {
  const ctx = setupTest();

  const observed = ctx.observe({
    changedPaths: { kind: 'truncated', head: ctx.head, paths: ['README.md'] },
    signoff: ctx.approve,
  });

  expect(ctx.decide({ observed })).toMatchObject({ kind: 'act' });
});

test('it ignores an approval at another head', () => {
  const ctx = setupTest();
  const observed = ctx.observe({ signoff: { ...ctx.approve, head: ctx.otherHead } });

  expect(ctx.decide({ observed })).toMatchObject({
    kind: 'finish',
    closeOut: { outcome: 'needs-signoff' },
  });
});

test('it finishes changes-requested for a send-back at the ctx.head, even with a red check', () => {
  const ctx = setupTest();

  const observed = ctx.observe({
    signoff: ctx.sendBack,
    checks: new Map([['pr / checks', 'failure']]),
  });

  expect(ctx.decide({ observed })).toStrictEqual(
    ctx.finished(observed, {
      outcome: 'changes-requested',
      signoff: ctx.matched,
      sentBack: { head: ctx.head, findings: 'Reword it.' },
    }),
  );
});

test('it finishes changes-requested ahead of stale, conflict and pending checks', () => {
  const ctx = setupTest();

  const observed = ctx.observe({
    signoff: ctx.sendBack,
    review: null,
    mergeable: 'conflict',
    checks: new Map(),
  });

  expect(ctx.decide({ observed })).toMatchObject({
    kind: 'finish',
    closeOut: { outcome: 'changes-requested' },
  });
});

test.each(['merged', 'closed'] as const)(
  'it finishes %s ahead of a send-back at the head',
  (state) => {
    const ctx = setupTest();
    const observed = ctx.observe({ state, signoff: ctx.sendBack });

    expect(ctx.decide({ observed })).toMatchObject({
      kind: 'finish',
      closeOut: { outcome: state },
    });
  },
);

test('it ignores a send-back at another head', () => {
  const ctx = setupTest();
  const observed = ctx.observe({ signoff: { ...ctx.sendBack, head: ctx.otherHead } });

  expect(ctx.decide({ observed })).toMatchObject({
    kind: 'finish',
    closeOut: { outcome: 'needs-signoff' },
  });
});

test('it finishes stale before needs-signoff when a push left the review behind', () => {
  const ctx = setupTest();
  const observed = ctx.observe({ review: null });

  expect(ctx.decide({ observed })).toMatchObject({
    kind: 'finish',
    closeOut: { outcome: 'stale', signoff: ctx.matched },
  });
});

test('it finishes repair for a conflict before needs-signoff', () => {
  const ctx = setupTest();
  const observed = ctx.observe({ mergeable: 'conflict' });

  expect(ctx.decide({ observed })).toMatchObject({
    kind: 'finish',
    closeOut: { outcome: 'repair', cause: 'conflict' },
  });
});

test('it finishes repair for a red check before needs-signoff', () => {
  const ctx = setupTest();
  const observed = ctx.observe({ checks: new Map([['pr / checks', 'failure']]) });

  expect(ctx.decide({ observed })).toMatchObject({
    kind: 'finish',
    closeOut: { outcome: 'repair', cause: 'checks-red' },
  });
});

test('it waits on a pending check before needs-signoff', () => {
  const ctx = setupTest();
  const observed = ctx.observe({ checks: new Map([['pr / checks', 'pending']]) });

  expect(ctx.decide({ observed })).toMatchObject({
    kind: 'wait',
    reason: 'checks pending',
  });
});

test('it finishes refused ahead of needs-signoff when the forge refused this head', () => {
  const ctx = setupTest();

  const step = ctx.decide({
    observed: ctx.observe(),
    acted: {
      at: brandSchemas.instant.parse(1000),
      head: ctx.head,
      answer: { kind: 'not-mergeable', reason: 'a ruleset blocks the merge' },
    },
  });

  expect(step).toMatchObject({ kind: 'finish', closeOut: { outcome: 'refused' } });
});

test('it caps the matched paths of the close-out at 50', () => {
  const ctx = setupTest();
  const paths = Array.from({ length: 60 }, (_unused, index) => `s${index}/SKILL.md`);
  const observed = ctx.observe({ changedPaths: { kind: 'read', head: ctx.head, paths } });

  expect(ctx.decide({ observed })).toMatchObject({
    closeOut: { signoff: { paths: paths.slice(0, 50) } },
  });
});
