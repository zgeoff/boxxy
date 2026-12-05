import { expect, test } from 'bun:test';
import type { AttemptRow, Edge, Effect, ForcedFailure, ItemId, LoadedRules } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import { buildMockFactId } from '@boxxy/model/test-utils/build-mock-fact-id';
import { buildMockPhaseKind } from '@boxxy/model/test-utils/build-mock-phase-kind';
import { createFakeNotifier } from '@boxxy/model/test-utils/create-fake-notifier';
import invariant from 'tiny-invariant';
import { sendNotices } from '../notices/send-notices.ts';
import { buildMockRelationChange } from '../test-utils/build-mock-relation-change.ts';
import type { TestDispatchOptions } from '../test-utils/create-test-dispatch.ts';
import { createTestDispatch } from '../test-utils/create-test-dispatch.ts';
import { closeOutAttempt } from './close-out-attempt.ts';
import { settleAttempt } from './settle-attempt.ts';

async function setupTest(options: TestDispatchOptions = {}) {
  const dispatch = await createTestDispatch(options);

  return {
    ...dispatch,
    claimAt: async (phase: string) => {
      const item = await dispatch.seedItem({ phase: brandSchemas.phaseName.parse(phase) });
      const claim = await dispatch.claim();

      invariant(claim?.attempt.item === item, `the claim picks the seeded ${phase} item`);

      return dispatch.readAttempt(claim.attempt.id);
    },
    closeOut: (attempt: AttemptRow, body: unknown) =>
      closeOutAttempt({
        store: dispatch.store,
        call: dispatch.buildCallRef(attempt),
        body,
        rules: dispatch.rules(),
        now: dispatch.clock.now(),
        newId: dispatch.newId,
      }),
    settle: (attempt: AttemptRow, forced: ForcedFailure | null = null) =>
      settleAttempt({
        repos: dispatch.repos,
        store: dispatch.store,
        attempt: attempt.id,
        forced,
        sessionStopped: true,
        rules: dispatch.rules(),
        actor: 'boxxy:runner:runner-1',
        now: dispatch.clock.now(),
        newId: dispatch.newId,
      }),
    readItem: async (item: ItemId) => {
      const detail = await dispatch.store.read((tx) =>
        tx.readItemDetail(item, dispatch.clock.now(), dispatch.rules()),
      );

      invariant(detail !== null, 'the item is stored');

      return detail;
    },
    listNotices: () => dispatch.store.read((tx) => tx.listUnsentNotices(10)),
    listOpenIssues: () =>
      dispatch.store.read((tx) =>
        tx.listOpenItems(
          brandSchemas.repoName.parse('example/app'),
          [brandSchemas.itemKindName.parse('core.issue')],
          dispatch.clock.now(),
          dispatch.rules(),
        ),
      ),
    mapOutcome: (rules: LoadedRules, phase: string, outcome: string, edge: Edge): LoadedRules => ({
      ...rules,
      kinds: new Map(
        [...rules.kinds].map(([name, kind]) => [
          name,
          {
            ...kind,
            pipeline: {
              ...kind.pipeline,
              steps: kind.pipeline.steps.map((step) =>
                step.phase === phase ? { ...step, on: { ...step.on, [outcome]: edge } } : step,
              ),
            },
          },
        ]),
      ),
    }),
  };
}

test('it settles a forced cause as failed and lost, whatever the close-out says', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  await ctx.closeOut(attempt, { result: { kind: 'accepted' }, relations: [], friction: [] });

  const result = await ctx.settle(attempt, 'timed-out');
  const after = await ctx.readAttempt(attempt.id);

  expect(result).toStrictEqual({ kind: 'applied' });

  expect([after.state, after.failure, after.outcome]).toStrictEqual([
    'failed',
    'timed-out',
    'lost',
  ]);
});

test('it settles an attempt with no close-out as closeout-missing', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  await ctx.settle(attempt);

  const after = await ctx.readAttempt(attempt.id);

  expect([after.state, after.failure, after.outcome]).toStrictEqual([
    'failed',
    'closeout-missing',
    'lost',
  ]);
});

test('it applies the item changes of an accepted triage in the settle change', async () => {
  const ctx = await setupTest();
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('triage');

  await ctx.closeOut(attempt, {
    result: { kind: 'accepted' },
    set: { designMode: 'attended', acceptance: [{ text: 'The app reads dark at night.' }] },
    relations: [{ type: 'relates-to', target: other }],
    friction: [{ target: { kind: 'skill', name: 'testing' }, change: 'Name the clock helper.' }],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const proposals = await ctx.listFacts('boxxy.proposal.recorded');

  const received: unknown = [
    detail.item.fields,
    detail.item.acceptance.map((criterion) => criterion.text),
    detail.relations.map((relation) => [relation.target, relation.type]),
    proposals.length,
  ];

  expect(received).toStrictEqual([
    { designMode: 'attended' },
    ['The app reads dark at night.'],
    [[other, 'relates-to']],
    1,
  ]);
});

test('it sends an item that triage accepts with no acceptance list on to a design that renders its prompt', async () => {
  const ctx = await setupTest();
  const item = await ctx.seedItem({ acceptance: [] });
  const triage = await ctx.claim();

  invariant(triage?.attempt.item === item, 'the claim picks the seeded triage item');

  const triageAttempt = await ctx.readAttempt(triage.attempt.id);

  await ctx.closeAndSettle(triageAttempt, {
    result: { kind: 'accepted' },
    relations: [],
    friction: [],
  });

  const design = await ctx.claim();

  invariant(design?.kind === 'start', 'the claim starts a session');

  const received: unknown = [
    design.attempt.item,
    design.attempt.phase,
    design.spawn.prompt.includes('## Acceptance'),
  ];

  expect(received).toStrictEqual([item, 'design', false]);
});

test('it keeps the attended design mode the owner set after a triage close-out asked for agent', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  await ctx.closeOut(attempt, {
    result: { kind: 'accepted' },
    set: { designMode: 'agent' },
    relations: [],
    friction: [],
  });

  await ctx.store.exclusive((tx) =>
    tx.applyChange({
      at: ctx.clock.now(),
      writes: [
        {
          op: 'update',
          table: 'items',
          key: { id: attempt.item },
          expect: {},
          set: { fields: { designMode: 'attended' } },
        },
      ],
      facts: [
        {
          id: buildMockFactId(),
          type: 'boxxy.item.edited',
          entity: `boxxy:item:${attempt.item}`,
          actor: 'boxxy:owner:local',
          payload: { fields: { designMode: 'attended' }, byAttempt: null },
        },
      ],
    }),
  );

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const [settled] = await ctx.listFacts('boxxy.attempt.settled');

  const received: unknown = [detail.item.fields, settled?.payload];

  expect(received).toMatchObject([
    { designMode: 'attended' },
    { skippedEffects: [{ effect: 'set-field', reason: 'the owner set an attended design' }] },
  ]);
});

test('it replaces the item body with the body of an accepted triage and records the edit', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  await ctx.closeOut(attempt, {
    result: { kind: 'accepted' },
    set: { body: '## Scope\n\nThe dark theme only.' },
    relations: [],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const edited = await ctx.listFacts('boxxy.item.edited');

  expect(detail.item.body).toBe('## Scope\n\nThe dark theme only.');

  expect(edited.map((fact) => [fact.entity, fact.payload])).toStrictEqual([
    [
      `boxxy:item:${attempt.item}`,
      { body: '## Scope\n\nThe dark theme only.', byAttempt: attempt.id },
    ],
  ]);
});

test('it keeps the item body when the triage outcome holds the item', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  await ctx.closeOut(attempt, {
    result: { kind: 'declined', reason: 'Out of scope.' },
    set: { body: 'A body the owner never saw.' },
    relations: [],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const [settled] = await ctx.listFacts('boxxy.attempt.settled');

  expect(detail.item.body).toBe('');

  expect(settled?.payload).toMatchObject({
    skippedEffects: expect.arrayContaining([
      { effect: 'set-body', reason: 'the item holds for the owner' },
    ]),
  });
});

test('it replaces the acceptance list with the list of a designed close-out and records the edit', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('design');

  await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Follow the system theme.', location: null },
      set: { acceptance: [{ text: 'The app reads dark at night.' }] },
    },
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const edited = await ctx.listFacts('boxxy.item.edited');

  const criteria = [{ id: 'a1', text: 'The app reads dark at night.', evidence: [] }];
  const received: unknown = detail.item.acceptance;

  expect(received).toStrictEqual(criteria);

  expect(edited.map((fact) => [fact.entity, fact.payload])).toStrictEqual([
    [`boxxy:item:${attempt.item}`, { acceptance: criteria, byAttempt: attempt.id }],
  ]);
});

test('it files each new open item of a designed close-out once and lists the open issue that a title matches', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('design');
  const [existing] = await ctx.listOpenIssues();

  invariant(existing !== undefined, 'the design item is an open issue');

  await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Follow the system theme.', location: null },
      openItems: [
        { kind: 'core.issue', title: '  ADD a dark   theme ', body: 'Found while designing.' },
        { kind: 'core.issue', title: 'Cache the theme', body: 'Found while designing.' },
        { kind: 'core.issue', title: 'cache the theme', body: 'Found again.' },
      ],
    },
    friction: [],
  });

  await ctx.settle(attempt);

  const [settled] = await ctx.listFacts('boxxy.attempt.settled');
  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(settled?.payload).toMatchObject({
    matched: [existing.id],
    skippedEffects: [{ effect: 'file-item', reason: 'the close-out names this title already' }],
  });

  expect(filed.map((fact) => fact.payload)).toMatchObject([
    {},
    { title: 'Cache the theme', foundInAttempt: attempt.id, acceptance: [] },
  ]);
});

test('it blocks an accepted item on the item a triage relation names as its source', async () => {
  const ctx = await setupTest();
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('triage');

  await ctx.closeOut(attempt, {
    result: { kind: 'accepted' },
    relations: [{ type: 'blocks', source: other }],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);

  const received: unknown = [detail.item.derived, detail.relations];

  expect(received).toStrictEqual([
    { state: 'blocked' },
    [expect.objectContaining({ source: other, target: attempt.item, type: 'blocks' })],
  ]);
});

test('it readies an item that waits on another once that item closes', async () => {
  const ctx = await setupTest();
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('triage');

  await ctx.closeOut(attempt, {
    result: { kind: 'accepted' },
    relations: [{ type: 'blocks', source: other }],
    friction: [],
  });

  await ctx.settle(attempt);
  await ctx.closeItem(other, 'done elsewhere');

  const detail = await ctx.readItem(attempt.item);

  const received: unknown = [detail.item.derived, detail.relations];

  expect(received).toStrictEqual([
    { state: 'ready' },
    [expect.objectContaining({ source: other, target: attempt.item, type: 'blocks' })],
  ]);
});

test('it adds a wait on another item when the rules hold the accepted item', async () => {
  const ctx = await setupTest();
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('triage');

  ctx.setRules(
    ctx.mapOutcome(ctx.rules(), 'triage', 'accepted', {
      hold: brandSchemas.rulesHoldReason.parse('accepted'),
    }),
  );

  await ctx.closeOut(attempt, {
    result: { kind: 'accepted' },
    relations: [{ type: 'blocks', source: other }],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const [settled] = await ctx.listFacts('boxxy.attempt.settled');

  const received: unknown = detail.relations;

  expect(received).toStrictEqual([
    expect.objectContaining({ source: other, target: attempt.item, type: 'blocks' }),
  ]);

  expect(settled?.payload).toMatchObject({ skippedEffects: [] });
});

test('it adds no other relation when the rules hold the accepted item', async () => {
  const ctx = await setupTest();
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('triage');

  ctx.setRules(
    ctx.mapOutcome(ctx.rules(), 'triage', 'accepted', {
      hold: brandSchemas.rulesHoldReason.parse('accepted'),
    }),
  );

  await ctx.closeOut(attempt, {
    result: { kind: 'accepted' },
    relations: [
      { type: 'blocks', target: other },
      { type: 'relates-to', source: other },
    ],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const [settled] = await ctx.listFacts('boxxy.attempt.settled');

  expect(detail.relations).toStrictEqual([]);

  expect(settled?.payload).toMatchObject({
    skippedEffects: [
      { effect: 'add-relation', reason: 'the item holds for the owner' },
      { effect: 'add-relation', reason: 'the item holds for the owner' },
    ],
  });
});

test('it skips a relation from another item that is live already, and still settles', async () => {
  const ctx = await setupTest();
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('triage');

  await ctx.store.exclusive((tx) =>
    tx.applyChange(buildMockRelationChange({ source: other, target: attempt.item })),
  );

  await ctx.closeOut(attempt, {
    result: { kind: 'accepted' },
    relations: [{ type: 'blocks', source: other }],
    friction: [],
  });

  const result = await ctx.settle(attempt);
  const [settled] = await ctx.listFacts('boxxy.attempt.settled');

  expect(result).toStrictEqual({ kind: 'applied' });

  expect(settled?.payload).toMatchObject({
    skippedEffects: [{ effect: 'add-relation', reason: 'the relation is live already' }],
  });
});

test('it skips a relation from another item that the item already relates to the same way', async () => {
  const ctx = await setupTest();
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('triage');

  await ctx.store.exclusive((tx) =>
    tx.applyChange(buildMockRelationChange({ source: attempt.item, target: other })),
  );

  await ctx.closeOut(attempt, {
    result: { kind: 'accepted' },
    relations: [{ type: 'blocks', source: other }],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const [settled] = await ctx.listFacts('boxxy.attempt.settled');

  const received: unknown = [detail.item.derived, detail.relations.length];

  expect(received).toStrictEqual([{ state: 'ready' }, 1]);

  expect(settled?.payload).toMatchObject({
    skippedEffects: [
      { effect: 'add-relation', reason: 'the relation would close a loop of blocks relations' },
    ],
  });
});

test('it skips a wait on another item that would close a longer loop of blocks relations', async () => {
  const ctx = await setupTest();
  const first = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const second = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('triage');

  await ctx.store.exclusive((tx) =>
    tx.applyChange(buildMockRelationChange({ source: attempt.item, target: first })),
  );

  await ctx.store.exclusive((tx) =>
    tx.applyChange(buildMockRelationChange({ source: first, target: second })),
  );

  await ctx.closeOut(attempt, {
    result: { kind: 'accepted' },
    relations: [{ type: 'blocks', source: second }],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const [settled] = await ctx.listFacts('boxxy.attempt.settled');

  const received: unknown = [detail.item.derived, detail.relations.length];

  expect(received).toStrictEqual([{ state: 'ready' }, 1]);

  expect(settled?.payload).toMatchObject({
    skippedEffects: [
      { effect: 'add-relation', reason: 'the relation would close a loop of blocks relations' },
    ],
  });
});

test('it adds a duplicate-of relation that points back at a live one', async () => {
  const ctx = await setupTest();
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('triage');

  const duplicateOf = brandSchemas.relationTypeName.parse('duplicate-of');

  await ctx.store.exclusive((tx) =>
    tx.applyChange(
      buildMockRelationChange({ source: other, target: attempt.item, type: duplicateOf }),
    ),
  );

  await ctx.closeOut(attempt, {
    result: { kind: 'accepted' },
    relations: [{ type: 'duplicate-of', target: other }],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const [settled] = await ctx.listFacts('boxxy.attempt.settled');

  expect(detail.relations.map((relation) => [relation.source, relation.target])).toStrictEqual([
    [other, attempt.item],
    [attempt.item, other],
  ]);

  expect(settled?.payload).toMatchObject({ skippedEffects: [] });
});

test('it makes the item of a blocked design wait on the item its close-out names', async () => {
  const ctx = await setupTest();
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('design');

  await ctx.closeOut(attempt, {
    result: {
      kind: 'blocked',
      reason: 'The theme needs the settings page first.',
      relations: [{ type: 'blocks', source: other }],
    },
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);

  const received: unknown = detail.relations;

  expect(received).toStrictEqual([
    expect.objectContaining({ source: other, target: attempt.item, type: 'blocks' }),
  ]);
});

test('it makes the item of a designed close-out wait on the item it names', async () => {
  const ctx = await setupTest();
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('design');

  await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Follow the system theme.', location: null },
      relations: [{ type: 'blocks', source: other }],
    },
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);

  const received: unknown = [detail.item.derived, detail.relations];

  expect(received).toStrictEqual([
    { state: 'blocked' },
    [expect.objectContaining({ source: other, target: attempt.item, type: 'blocks' })],
  ]);
});

test('it makes the designed item wait on an open item that its design files to block it', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('design');

  await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Scaffold the theme package, then theme the app.', location: null },
      set: { acceptance: [{ text: 'The app follows the system theme' }] },
      openItems: [
        {
          kind: 'core.issue',
          title: 'Scaffold the theme package',
          body: 'Found while designing.',
          blocks: ['item'],
        },
      ],
    },
    friction: [],
  });

  await ctx.settle(attempt);

  const issues = await ctx.listOpenIssues();

  const scaffold = issues.find((issue) => issue.title === 'Scaffold the theme package');

  const detail = await ctx.readItem(attempt.item);

  const received: unknown = [detail.item.derived, detail.relations];

  expect(received).toStrictEqual([
    { state: 'blocked' },
    [expect.objectContaining({ source: scaffold?.id, target: attempt.item, type: 'blocks' })],
  ]);
});

test('it records the blocks links between the open items of a design by their keys', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('design');

  await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Scaffold the theme package, then add the alerts.', location: null },
      set: { acceptance: [{ text: 'The app follows the system theme' }] },
      openItems: [
        {
          kind: 'core.issue',
          title: 'Scaffold the theme package',
          body: 'Found while designing.',
          key: 'scaffold',
          blocks: ['item', 'alerts'],
        },
        {
          kind: 'core.issue',
          title: 'Alert on a missing theme',
          body: 'Found while designing.',
          key: 'alerts',
          blockedBy: ['scaffold', 'item'],
        },
      ],
    },
    friction: [],
  });

  await ctx.settle(attempt);

  const issues = await ctx.listOpenIssues();

  const scaffold = issues.find((issue) => issue.title === 'Scaffold the theme package');
  const alerts = issues.find((issue) => issue.title === 'Alert on a missing theme');

  invariant(scaffold !== undefined && alerts !== undefined, 'the design files both open items');

  const detail = await ctx.readItem(alerts.id);

  expect(detail.relations).toIncludeSameMembers([
    expect.objectContaining({ source: scaffold.id, target: alerts.id, type: 'blocks' }),
    expect.objectContaining({ source: attempt.item, target: alerts.id, type: 'blocks' }),
  ]);
});

test('it makes the designed item wait on the open issue that a blocking open item matches', async () => {
  const ctx = await setupTest();
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('design');

  await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Theme the app once the dark theme lands.', location: null },
      set: { acceptance: [{ text: 'The app follows the system theme' }] },
      openItems: [
        { kind: 'core.issue', title: 'Add a dark theme', body: 'Found.', blocks: ['item'] },
      ],
    },
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);

  const received: unknown = [detail.item.derived, detail.relations];

  expect(received).toStrictEqual([
    { state: 'blocked' },
    [expect.objectContaining({ source: other, target: attempt.item, type: 'blocks' })],
  ]);
});

test('it files an open item that shares the title of the item it links to', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('design');

  await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Theme the app once the dark theme lands.', location: null },
      openItems: [
        { kind: 'core.issue', title: 'Add a dark theme', body: 'Found.', blocks: ['item'] },
      ],
    },
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const [settled] = await ctx.listFacts('boxxy.attempt.settled');

  const received: unknown = [
    detail.relations.map((relation) => [relation.target, relation.type]),
    settled?.payload,
  ];

  expect(received).toStrictEqual([
    [[attempt.item, 'blocks']],
    expect.objectContaining({ skippedEffects: [] }),
  ]);
});

test('it withholds a blocks link from an open item that matches the held designed item', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('design');

  ctx.setRules(
    ctx.mapOutcome(ctx.rules(), 'design', 'designed', {
      hold: brandSchemas.rulesHoldReason.parse('designed'),
    }),
  );

  await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Export the theme after this work.', location: null },
      openItems: [
        {
          kind: 'core.issue',
          title: 'Add a dark theme',
          body: 'The same work.',
          key: 'same',
          blocks: ['export'],
        },
        { kind: 'core.issue', title: 'Export the theme', body: 'Found.', key: 'export' },
      ],
    },
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);

  expect(detail.relations).toStrictEqual([]);
});

test('it rejects a design whose open items block each other in a loop', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('design');

  const answer = await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Scaffold the theme package, then add the alerts.', location: null },
      openItems: [
        {
          kind: 'core.issue',
          title: 'Scaffold',
          body: 'Found.',
          key: 'scaffold',
          blocks: ['item'],
        },
        {
          kind: 'core.issue',
          title: 'Alerts',
          body: 'Found.',
          key: 'alerts',
          blocks: ['scaffold'],
          blockedBy: ['item'],
        },
      ],
    },
    friction: [],
  });

  expect(answer).toStrictEqual({
    kind: 'rejected',
    problems: [
      {
        kind: 'phase-rule',
        message: "the open items' blocks links make a loop: scaffold → item → alerts → scaffold",
      },
    ],
  });
});

test('it makes the item of a blocked build wait on the item its close-out names', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('build');
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('design') });

  await ctx.closeOut(attempt, {
    result: { kind: 'blocked', reason: 'The settings page must land first.' },
    criteria: [],
    openItems: [],
    relations: [{ type: 'blocks', source: other }],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);

  const received: unknown = detail.relations;

  expect(received).toStrictEqual([
    expect.objectContaining({ source: other, target: attempt.item, type: 'blocks' }),
  ]);
});

test('it files an open item as the kind it names, with the security mark it sets', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('design');

  await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Follow the system theme.', location: null },
      openItems: [
        { kind: 'core.idea', title: 'Escape the theme name', body: 'Found.', security: true },
      ],
    },
    friction: [],
  });

  await ctx.settle(attempt);

  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(filed.map((fact) => fact.payload)).toMatchObject([
    { kind: 'core.issue', fields: {} },
    { kind: 'core.idea', title: 'Escape the theme name', fields: { security: true } },
  ]);
});

test('it files an open item whose title matches an open item of another kind', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('design');
  const [existing] = await ctx.listOpenIssues();

  invariant(existing !== undefined, 'the design item is an open issue');

  await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Follow the system theme.', location: null },
      openItems: [{ kind: 'core.idea', title: existing.title, body: 'Found while designing.' }],
    },
    friction: [],
  });

  await ctx.settle(attempt);

  const [settled] = await ctx.listFacts('boxxy.attempt.settled');
  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(settled?.payload).toMatchObject({ matched: [] });

  expect(filed.map((fact) => fact.payload)).toMatchObject([
    { kind: 'core.issue' },
    { kind: 'core.idea', title: existing.title },
  ]);
});

test('it rejects a close-out that files an open item of a kind the rules lack', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('design');

  const answer = await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Follow the system theme.', location: null },
      openItems: [{ kind: 'core.epic', title: 'Theme every screen', body: 'Found.' }],
    },
    friction: [],
  });

  expect(answer).toStrictEqual({
    kind: 'rejected',
    problems: [{ kind: 'unknown-kind', itemKind: 'core.epic' }],
  });
});

test('it keeps the acceptance list, and still files the open items, when the rules hold a designed item', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('design');

  ctx.setRules(
    ctx.mapOutcome(ctx.rules(), 'design', 'designed', {
      hold: brandSchemas.rulesHoldReason.parse('designed'),
    }),
  );

  await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Follow the system theme.', location: null },
      set: { acceptance: [{ text: 'A list the owner never saw.' }] },
      openItems: [{ kind: 'core.issue', title: 'Cache the theme', body: 'Found.' }],
    },
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const [settled] = await ctx.listFacts('boxxy.attempt.settled');
  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(detail.item.acceptance.map((criterion) => criterion.text)).toStrictEqual([
    'The app reads dark when the system does.',
  ]);

  expect(settled?.payload).toMatchObject({
    skippedEffects: [{ effect: 'set-acceptance', reason: 'the item holds for the owner' }],
  });

  expect(filed.map((fact) => fact.payload)).toMatchObject([{}, { title: 'Cache the theme' }]);
});

test('it withholds the close of a declined triage, holds the item, and writes the notice', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  await ctx.closeOut(attempt, {
    result: { kind: 'declined', reason: 'Out of scope.' },
    relations: [],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const [settled] = await ctx.listFacts('boxxy.attempt.settled');
  const notices = await ctx.listNotices();

  const position = detail.item.position;

  invariant(position.kind === 'hold', 'the declined item holds');

  const received: unknown = [detail.item.closedAt, position.reason, position.then, position.round];

  expect(received).toStrictEqual([null, 'declined', 'triage', 2]);

  expect(settled?.payload).toMatchObject({
    skippedEffects: [{ effect: 'close-item', reason: 'the item holds for the owner' }],
  });

  expect(notices).toMatchObject([{ item: attempt.item, reason: 'declined', tries: 0 }]);
});

test('it holds the item for host failures used up at the fifth resume-lost build, and writes the notice', async () => {
  const ctx = await setupTest();
  let attempt = await ctx.claimAt('build');

  for (let earlier = 1; earlier < 5; earlier += 1) {
    await ctx.settle(attempt, 'resume-lost');

    const claim = await ctx.claim();

    invariant(claim !== null, 'the item stays at build after a host failure');

    attempt = await ctx.readAttempt(claim.attempt.id);
  }

  await ctx.settle(attempt, 'resume-lost');

  const detail = await ctx.readItem(attempt.item);
  const notices = await ctx.listNotices();

  const position: unknown = detail.item.position;

  expect(position).toStrictEqual({
    kind: 'hold',
    reason: 'host failures used up',
    // oxlint-disable-next-line unicorn/no-thenable -- `then` names the phase a hold resumes; the object is never awaited
    then: 'build',
    round: 2,
  });

  expect(notices).toMatchObject([{ item: attempt.item, reason: 'host failures used up' }]);
});

test('it holds a triage that needs the owner open at triage, and writes the notice', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  await ctx.closeOut(attempt, {
    result: { kind: 'needs-owner', question: 'Should the export cover archived projects?' },
    relations: [],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const notices = await ctx.listNotices();

  const position = detail.item.position;

  invariant(position.kind === 'hold', 'the item holds');

  const received: unknown = [detail.item.closedAt, position.reason, position.then];

  expect(received).toStrictEqual([null, 'needs-owner', 'triage']);
  expect(notices).toMatchObject([{ item: attempt.item, reason: 'needs-owner', tries: 0 }]);
});

test('it files each part of a split triage and closes the item when the rules end the split', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  await ctx.closeOut(attempt, {
    result: {
      kind: 'split',
      openItems: [
        { kind: 'core.issue', title: 'Export projects as CSV', body: 'One part of the export.' },
        { kind: 'core.issue', title: 'Export projects as JSON', body: 'The other part.' },
      ],
    },
    relations: [],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const filed = await ctx.listFacts('boxxy.item.filed');

  const received: unknown = [detail.item.closeReason, detail.item.position];

  expect(received).toStrictEqual(['split', { kind: 'end', reason: 'split' }]);

  expect(filed.map((fact) => fact.payload)).toMatchObject([
    {},
    { title: 'Export projects as CSV', foundInAttempt: attempt.id },
    { title: 'Export projects as JSON', foundInAttempt: attempt.id },
  ]);
});

test('it files a part of a split triage that has the title of the item it closes', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  await ctx.closeOut(attempt, {
    result: {
      kind: 'split',
      openItems: [{ kind: 'core.issue', title: 'Add a dark theme', body: 'The theme toggle.' }],
    },
    relations: [],
    friction: [],
  });

  await ctx.settle(attempt);

  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(filed.map((fact) => fact.payload)).toMatchObject([
    {},
    { title: 'Add a dark theme', foundInAttempt: attempt.id },
  ]);
});

test('it still files the parts of a split triage, and keeps the item open, when the rules hold the split', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  ctx.setRules(
    ctx.mapOutcome(ctx.rules(), 'triage', 'split', {
      hold: brandSchemas.rulesHoldReason.parse('split'),
    }),
  );

  await ctx.closeOut(attempt, {
    result: {
      kind: 'split',
      openItems: [{ kind: 'core.issue', title: 'Export projects as CSV', body: 'One part.' }],
    },
    relations: [],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(detail.item.closedAt).toBeNull();

  expect(filed.map((fact) => fact.payload)).toMatchObject([
    {},
    { title: 'Export projects as CSV' },
  ]);
});

test('it leaves the attempt and the item as they were when the notice of its hold is refused 6 times', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  const notifier = createFakeNotifier();

  await ctx.closeOut(attempt, {
    result: { kind: 'declined', reason: 'Out of scope.' },
    relations: [],
    friction: [],
  });

  await ctx.settle(attempt);

  const before = [await ctx.readAttempt(attempt.id), await ctx.readItem(attempt.item)];

  notifier.failAlways({ kind: 'refused', reason: 'session_dead' });

  for (let tick = 0; tick < 6; tick += 1) {
    await sendNotices({ store: ctx.store, notifier, now: ctx.clock.now() });

    ctx.clock.advance(900_000);
  }

  const after = [await ctx.readAttempt(attempt.id), await ctx.readItem(attempt.item)];

  const notices = await ctx.listNotices();

  expect(after).toStrictEqual(before);
  expect(notices).toMatchObject([{ item: attempt.item, tries: 6, sentAt: null }]);
});

test('it closes a duplicate and adds the relation when the rules end the outcome', async () => {
  const ctx = await setupTest();
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('triage');

  ctx.setRules(ctx.mapOutcome(ctx.rules(), 'triage', 'duplicate', { end: 'duplicate' }));

  await ctx.closeOut(attempt, {
    result: { kind: 'duplicate', of: other },
    relations: [],
    friction: [],
  });

  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const notices = await ctx.listNotices();

  const received: unknown = [
    detail.item.closeReason,
    detail.relations.map((relation) => [relation.target, relation.type]),
    notices,
  ];

  expect(received).toStrictEqual(['duplicate', [[other, 'duplicate-of']], []]);
});

test('it settles a stored close-out whose effects repeat a relation and a close, and lists each skip', async () => {
  const ctx = await setupTest();
  const other = await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });
  const attempt = await ctx.claimAt('triage');

  const rules = ctx.rules();
  const relatesTo = brandSchemas.relationTypeName.parse('relates-to');
  const duplicateOf = brandSchemas.relationTypeName.parse('duplicate-of');

  const effects: Effect[] = [
    { kind: 'add-relation', relation: { type: relatesTo, target: other } },
    { kind: 'add-relation', relation: { type: relatesTo, target: other } },
    { kind: 'add-relation', relation: { type: duplicateOf, target: other } },
    { kind: 'add-relation', relation: { type: relatesTo, target: attempt.item } },
    { kind: 'close-item', reason: 'duplicate', of: other },
    { kind: 'close-item', reason: 'Not wanted', of: null },
  ];

  await ctx.closeOut(attempt, { result: { kind: 'accepted' }, relations: [], friction: [] });

  ctx.setRules({
    ...rules,
    phases: new Map([
      ...rules.phases,
      [
        brandSchemas.phaseName.parse('triage'),
        {
          ...buildMockPhaseKind({ name: 'triage', outcomes: ['accepted'] }),
          settle: () => ({
            state: 'succeeded',
            failure: null,
            outcome: 'accepted',
            effects,
            frictionDropped: 0,
          }),
        },
      ],
    ]),
  });

  const result = await ctx.settle(attempt);
  const detail = await ctx.readItem(attempt.item);
  const [settled] = await ctx.listFacts('boxxy.attempt.settled');

  expect(result).toStrictEqual({ kind: 'applied' });

  expect(detail.relations.map((relation) => [relation.type, relation.target])).toStrictEqual([
    [relatesTo, other],
    [duplicateOf, other],
  ]);

  expect(settled?.payload).toMatchObject({
    skippedEffects: [
      { effect: 'add-relation', reason: 'the relation is live already' },
      { effect: 'add-relation', reason: 'an item has no relation to itself' },
      { effect: 'add-relation', reason: 'the relation is live already' },
      { effect: 'close-item', reason: 'the item is closed' },
    ],
  });
});

test('it files each new open item of a build once, untriaged, with the builder kind in the body', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('build');

  await ctx.closeOut(attempt, {
    result: { kind: 'blocked', reason: 'The theme needs a decision.' },
    criteria: [],
    openItems: [
      { kind: 'core.issue', title: 'Cache the theme', body: 'Found while building.' },
      { kind: 'core.issue', title: 'cache the theme', body: 'Found again.' },
    ],
    friction: [],
  });

  await ctx.settle(attempt);

  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(filed.map((fact) => fact.payload)).toMatchObject([
    {},
    {
      kind: 'core.idea',
      title: 'Cache the theme',
      outcome:
        'Found while building.\n\nThe build that found this suggested the kind `core.issue`.',
      foundInAttempt: attempt.id,
      acceptance: [],
    },
  ]);
});

test('it files a build open item that names a repo boxxy manages in that repo, and nothing in its own', async () => {
  const lib = brandSchemas.repoName.parse('example/lib');

  const ctx = await setupTest({ repos: [brandSchemas.repoName.parse('example/app'), lib] });
  const attempt = await ctx.claimAt('build');

  await ctx.closeOut(attempt, {
    result: { kind: 'blocked', reason: 'The theme needs a decision.' },
    criteria: [],
    openItems: [
      { kind: 'core.issue', title: 'Cache the theme', body: 'It lives in lib.', repo: lib },
    ],
    friction: [],
  });

  await ctx.settle(attempt);

  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(filed).toHaveLength(2);

  expect(filed[1]?.payload).toStrictEqual({
    id: expect.any(String),
    kind: 'core.idea',
    repo: lib,
    title: 'Cache the theme',
    outcome: 'It lives in lib.\n\nThe build that found this suggested the kind `core.issue`.',
    body: '',
    acceptance: [],
    fields: {},
    labels: [],
    foundInAttempt: attempt.id,
    filedBy: expect.any(String),
    filedAt: expect.any(Number),
    closedAt: null,
    closeReason: null,
  });
});

test('it files a build open item that names a repo boxxy does not manage in its own repo, naming that repo', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('build');

  await ctx.closeOut(attempt, {
    result: { kind: 'blocked', reason: 'The theme needs a decision.' },
    criteria: [],
    openItems: [
      {
        kind: 'core.issue',
        title: 'Cache the theme',
        body: 'It lives upstream.',
        repo: 'vendor/theme',
      },
    ],
    friction: [],
  });

  await ctx.settle(attempt);

  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(filed).toHaveLength(2);

  expect(filed[1]?.payload).toStrictEqual({
    id: expect.any(String),
    kind: 'core.idea',
    repo: 'example/app',
    title: 'Cache the theme',
    outcome:
      "It lives upstream.\n\nThe build that found this says the fix belongs in `vendor/theme`, which boxxy doesn't manage.\n\nThe build that found this suggested the kind `core.issue`.",
    body: '',
    acceptance: [],
    fields: {},
    labels: [],
    foundInAttempt: attempt.id,
    filedBy: expect.any(String),
    filedAt: expect.any(Number),
    closedAt: null,
    closeReason: null,
  });
});

test('it files a build open item that names the repo of its item as one that names none', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('build');

  await ctx.closeOut(attempt, {
    result: { kind: 'blocked', reason: 'The theme needs a decision.' },
    criteria: [],
    openItems: [
      { kind: 'core.issue', title: 'Cache the theme', body: 'Found.', repo: 'example/app' },
    ],
    friction: [],
  });

  await ctx.settle(attempt);

  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(filed).toHaveLength(2);

  expect(filed[1]?.payload).toStrictEqual({
    id: expect.any(String),
    kind: 'core.idea',
    repo: 'example/app',
    title: 'Cache the theme',
    outcome: 'Found.\n\nThe build that found this suggested the kind `core.issue`.',
    body: '',
    acceptance: [],
    fields: {},
    labels: [],
    foundInAttempt: attempt.id,
    filedBy: expect.any(String),
    filedAt: expect.any(Number),
    closedAt: null,
    closeReason: null,
  });
});

test('it matches a build open item against the open items of the repo it files in', async () => {
  const lib = brandSchemas.repoName.parse('example/lib');

  const ctx = await setupTest({ repos: [brandSchemas.repoName.parse('example/app'), lib] });
  const attempt = await ctx.claimAt('build');

  await ctx.seedItem({
    kind: brandSchemas.itemKindName.parse('core.idea'),
    title: 'Cache the theme',
  });

  await ctx.closeOut(attempt, {
    result: { kind: 'blocked', reason: 'The theme needs a decision.' },
    criteria: [],
    openItems: [{ kind: 'core.issue', title: 'Cache the theme', body: 'In lib.', repo: lib }],
    friction: [],
  });

  await ctx.settle(attempt);

  const [settled] = await ctx.listFacts('boxxy.attempt.settled');
  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(settled?.payload).toMatchObject({ matched: [] });
  expect(filed).toHaveLength(3);

  expect(filed[2]?.payload).toStrictEqual({
    id: expect.any(String),
    kind: 'core.idea',
    repo: lib,
    title: 'Cache the theme',
    outcome: 'In lib.\n\nThe build that found this suggested the kind `core.issue`.',
    body: '',
    acceptance: [],
    fields: {},
    labels: [],
    foundInAttempt: attempt.id,
    filedBy: expect.any(String),
    filedAt: expect.any(Number),
    closedAt: null,
    closeReason: null,
  });
});

test('it lists the open idea of the named repo that a build open item matches', async () => {
  const lib = brandSchemas.repoName.parse('example/lib');

  const ctx = await setupTest({ repos: [brandSchemas.repoName.parse('example/app'), lib] });
  const attempt = await ctx.claimAt('build');

  const idea = await ctx.seedItem({
    kind: brandSchemas.itemKindName.parse('core.idea'),
    title: 'Cache the theme',
    repo: lib,
  });

  await ctx.closeOut(attempt, {
    result: { kind: 'blocked', reason: 'The theme needs a decision.' },
    criteria: [],
    openItems: [{ kind: 'core.issue', title: 'Cache the theme', body: 'In lib.', repo: lib }],
    friction: [],
  });

  await ctx.settle(attempt);

  const [settled] = await ctx.listFacts('boxxy.attempt.settled');
  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(settled?.payload).toMatchObject({ matched: [idea] });
  expect(filed).toHaveLength(2);
  expect(filed[1]?.payload).toMatchObject({ id: idea, repo: lib, title: 'Cache the theme' });
});

test('it lists the open idea that a title of a build open item matches, whatever kind the builder gave it', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('build');

  const idea = await ctx.seedItem({
    kind: brandSchemas.itemKindName.parse('core.idea'),
    title: 'Cache the theme',
  });

  await ctx.closeOut(attempt, {
    result: { kind: 'blocked', reason: 'The theme needs a decision.' },
    criteria: [],
    openItems: [
      { kind: 'core.issue', title: '  CACHE the   theme ', body: 'Found while building.' },
    ],
    friction: [],
  });

  await ctx.settle(attempt);

  const [settled] = await ctx.listFacts('boxxy.attempt.settled');
  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(settled?.payload).toMatchObject({ matched: [idea] });
  expect(filed.map((fact) => fact.payload)).toMatchObject([{}, {}]);
});

test('it lists an open item whose title the close-out repeats as a skipped effect', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('build');

  await ctx.closeOut(attempt, {
    result: { kind: 'blocked', reason: 'The theme needs a decision.' },
    criteria: [],
    openItems: [
      { kind: 'core.issue', title: 'Cache the theme', body: 'Found while building.' },
      { kind: 'core.issue', title: 'cache the theme', body: 'Found again.' },
    ],
    friction: [],
  });

  await ctx.settle(attempt);

  const [settled] = await ctx.listFacts('boxxy.attempt.settled');

  expect(settled?.payload).toMatchObject({
    matched: [],
    skippedEffects: [{ effect: 'file-item', reason: 'the close-out names this title already' }],
  });
});

test('it settles as unsettleable, and keeps the returned name apart, when the phase code answers an unlisted outcome', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  const rules = ctx.rules();

  await ctx.closeOut(attempt, { result: { kind: 'accepted' }, relations: [], friction: [] });

  ctx.setRules({
    ...rules,
    phases: new Map([
      ...rules.phases,
      [
        brandSchemas.phaseName.parse('triage'),
        {
          ...buildMockPhaseKind({ name: 'triage', outcomes: ['accepted'] }),
          settle: () => ({
            state: 'succeeded',
            failure: null,
            outcome: 'approved',
            effects: [],
            frictionDropped: 0,
          }),
        },
      ],
    ]),
  });

  await ctx.settle(attempt);

  const after = await ctx.readAttempt(attempt.id);

  expect([after.failure, after.outcome, after.returnedOutcome]).toStrictEqual([
    'closeout-unsettleable',
    'unsettleable',
    'approved',
  ]);
});

test('it writes a notify notice at settle for an edge with notify, and holds nothing', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  ctx.setRules(
    ctx.mapOutcome(ctx.rules(), 'triage', 'accepted', { end: 'accepted', notify: true }),
  );

  await ctx.closeOut(attempt, { result: { kind: 'accepted' }, relations: [], friction: [] });
  await ctx.settle(attempt);

  const detail = await ctx.readItem(attempt.item);
  const notices = await ctx.listNotices();

  expect(detail.item.position).toStrictEqual({ kind: 'end', reason: 'accepted' });

  expect(notices).toMatchObject([
    {
      kind: 'notify',
      item: attempt.item,
      phase: 'triage',
      reason: 'the step closed out accepted',
      tries: 0,
    },
  ]);
});

test('it writes no notice for an edge without notify', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  ctx.setRules(ctx.mapOutcome(ctx.rules(), 'triage', 'accepted', { end: 'accepted' }));

  await ctx.closeOut(attempt, { result: { kind: 'accepted' }, relations: [], friction: [] });
  await ctx.settle(attempt);

  const notices = await ctx.listNotices();

  expect(notices).toStrictEqual([]);
});

test('it writes only the hold notice for a hold edge with notify', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  ctx.setRules(
    ctx.mapOutcome(ctx.rules(), 'triage', 'accepted', {
      hold: brandSchemas.rulesHoldReason.parse('blocked'),
      notify: true,
    }),
  );

  await ctx.closeOut(attempt, { result: { kind: 'accepted' }, relations: [], friction: [] });
  await ctx.settle(attempt);

  const notices = await ctx.listNotices();

  expect(notices).toMatchObject([{ kind: 'hold', item: attempt.item }]);
});

test('it files an open item with its acceptance lines and their tags', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('design');

  await ctx.closeOut(attempt, {
    result: {
      kind: 'designed',
      design: { text: 'Follow the system theme.', location: null },
      openItems: [
        {
          kind: 'core.idea',
          title: 'Escape the theme name',
          body: 'Found.',
          acceptance: [
            { text: 'The theme name is escaped', tags: ['prod'] },
            { text: 'No other change' },
          ],
        },
      ],
    },
    friction: [],
  });

  await ctx.settle(attempt);

  const filed = await ctx.listFacts('boxxy.item.filed');

  expect(filed.map((fact) => fact.payload)).toMatchObject([
    {},
    {
      title: 'Escape the theme name',
      acceptance: [
        { id: 'a1', text: 'The theme name is escaped', evidence: [], tags: ['prod'] },
        { id: 'a2', text: 'No other change', evidence: [] },
      ],
    },
  ]);
});

test('it refuses a second settle for capacity once the first removed the attempt', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.claimAt('triage');

  await ctx.settle(attempt, 'no-capacity');

  const result = await ctx.settle(attempt, 'no-capacity');

  expect(result).toStrictEqual({ kind: 'refused', reason: 'attempt-removed' });
});

test.each([['spawn-refused'], ['host-unavailable']] as const)(
  '#settleAttempt throws for a %s with no refusal',
  async (forced) => {
    const ctx = await setupTest();
    const attempt = await ctx.claimAt('build');

    expect(ctx.settle(attempt, forced)).rejects.toThrow(/refusal/u);
  },
);
