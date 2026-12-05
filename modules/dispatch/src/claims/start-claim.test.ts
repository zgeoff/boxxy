import { expect, test } from 'bun:test';
import { brandSchemas } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { claimNextPick } from '../test-utils/claim-next-pick.ts';
import { createTestDispatch } from '../test-utils/create-test-dispatch.ts';
import { startClaim } from './start-claim.ts';

async function setupTest() {
  const dispatch = await createTestDispatch();

  const claimStarted = async () => {
    const claim = await claimNextPick({
      store: dispatch.store,
      runner: dispatch.runner,
      rules: dispatch.rules(),
      now: dispatch.clock.now(),
      newId: dispatch.newId,
      backoff: dispatch.backoff,
      spawn: dispatch.spawn,
    });

    invariant(claim?.kind === 'start', 'the claim starts the seeded item');

    return claim;
  };

  return {
    ...dispatch,
    claimBuild: async () => {
      await dispatch.seedItem({ phase: brandSchemas.phaseName.parse('build') });

      return claimStarted();
    },
    claimStarted,
    start: (claim: Parameters<typeof startClaim>[0]['claim']) =>
      startClaim({
        spawn: dispatch.spawn,
        store: dispatch.store,
        worker: dispatch.worker,
        rules: dispatch.rules(),
        claim,
        now: dispatch.clock.now(),
        newId: dispatch.newId,
        backoff: dispatch.backoff,
      }),
  };
}

test('it records the started session, its caller and its agent session', async () => {
  const ctx = await setupTest();
  const claim = await ctx.claimBuild();

  await ctx.start(claim);

  const after = await ctx.readAttempt(claim.attempt.id);
  const bound = await ctx.listFacts('boxxy.attempt.session_bound');

  const received: unknown = [after.state, after.atcSession, after.caller, bound.length];

  expect(received).toStrictEqual([
    'running',
    'atc-1',
    { issuer: 'fake-worker', subject: 'atc-1' },
    1,
  ]);
});

test('it clears the kept session and hands its agent session to the rework that wakes it', async () => {
  const ctx = await setupTest();
  const first = await ctx.seedBuild();
  const reading = await ctx.worker.reconcile(first);

  invariant(reading.kind !== 'absent' && reading.agentSession !== null, 'the session is kept');

  const agentSession = reading.agentSession;

  const second = await ctx.seedReworkAfter(first);
  const item = await ctx.store.read((tx) => tx.readItem(second.item, ctx.clock.now(), ctx.rules()));
  const holder = await ctx.store.read((tx) => tx.findAttemptByAgentSession(agentSession));

  expect([item?.keptSession, holder]).toStrictEqual([null, second.id]);
});

test('it hands an unanswered spawn to the reconcile table', async () => {
  const ctx = await setupTest();
  const claim = await ctx.claimBuild();

  ctx.worker.failNext('start', { kind: 'unknown', reason: 'socket closed' });

  await ctx.start(claim);

  const after = await ctx.readAttempt(claim.attempt.id);

  expect([after.state, after.atcSession]).toStrictEqual(['reconciling', null]);
});

test('it deletes the attempt of a spawn refused for capacity, and records the refusal and the settled fact', async () => {
  const ctx = await setupTest();
  const claim = await ctx.claimBuild();

  const refusal = {
    code: 'host_unavailable',
    problem: 'ram_budget_exceeded',
    message: 'not enough pages',
  };

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'capacity',
    reason: 'host_unavailable (ram_budget_exceeded): not enough pages',
    refusal,
  });

  await ctx.start(claim);

  const attempts = await ctx.listAttempts(claim.attempt.item);
  const refusals = await ctx.readCapacityRefusals();
  const settled = await ctx.listFacts('boxxy.attempt.settled');

  expect([attempts, refusals]).toStrictEqual([
    [],
    {
      latest: { attempt: claim.attempt.id, at: ctx.clock.now(), refusal },
      count: 1,
    },
  ]);

  expect(settled).toStrictEqual([
    expect.objectContaining({
      payload: expect.objectContaining({
        attempt: claim.attempt.id,
        failure: 'no-capacity',
        refusal,
      }),
    }),
  ]);
});

test('it holds the pool of a spawn refused for capacity back for 60 seconds', async () => {
  const ctx = await setupTest();
  const claim = await ctx.claimBuild();

  ctx.worker.failNext('start', { kind: 'refused', cause: 'capacity', reason: 'no free slot' });

  await ctx.start(claim);

  const inside = brandSchemas.instant.parse(ctx.clock.now() + 59_999);
  const atEnd = brandSchemas.instant.parse(ctx.clock.now() + 60_000);

  expect([ctx.backoff.listHeld(inside), ctx.backoff.listHeld(atEnd)]).toStrictEqual([
    claim.attempt.pool === null ? [] : [claim.attempt.pool],
    [],
  ]);
});

test('it gives an item one attempt, numbered 1, after refusals for capacity and a spawn that starts', async () => {
  const ctx = await setupTest();
  const first = await ctx.claimBuild();

  ctx.worker.failNext('start', { kind: 'refused', cause: 'capacity', reason: 'no free slot' });

  await ctx.start(first);

  ctx.clock.advance(61_000);

  const second = await ctx.claimStarted();

  ctx.worker.failNext('start', { kind: 'refused', cause: 'capacity', reason: 'no free slot' });

  await ctx.start(second);

  ctx.clock.advance(61_000);

  const third = await ctx.claimStarted();

  ctx.worker.failNext('start', { kind: 'refused', cause: 'capacity', reason: 'no free slot' });

  await ctx.start(third);

  ctx.clock.advance(61_000);

  const fourth = await ctx.claimStarted();

  await ctx.start(fourth);

  const attempts = await ctx.listAttempts(first.attempt.item);
  const refusals = await ctx.readCapacityRefusals();

  expect([attempts.map((row) => [row.number, row.state]), refusals.count]).toStrictEqual([
    [[1, 'running']],
    0,
  ]);
});

test("it stores atc's refusal on the attempt of a spawn refused for another cause", async () => {
  const ctx = await setupTest();
  const claim = await ctx.claimBuild();

  const refusal = { code: 'unknown_target', problem: null, message: 'no such target' };

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'other',
    reason: 'unknown_target: no such target',
    refusal,
  });

  await ctx.start(claim);

  const after = await ctx.readAttempt(claim.attempt.id);
  const refusals = await ctx.readCapacityRefusals();

  expect([after.state, after.refusal, refusals.count]).toStrictEqual(['failed', refusal, 0]);
});

test('it settles a spawn refused for another cause as spawn-refused, with no backoff', async () => {
  const ctx = await setupTest();
  const claim = await ctx.claimBuild();

  ctx.worker.failNext('start', { kind: 'refused', cause: 'other', reason: 'unknown target' });

  await ctx.start(claim);

  const after = await ctx.readAttempt(claim.attempt.id);

  expect([after.failure, ctx.backoff.listHeld(ctx.clock.now())]).toStrictEqual([
    'spawn-refused',
    [],
  ]);
});

test("it settles a spawn that the worker's own check refuses as spawn-refused, with its refusal", async () => {
  const ctx = await setupTest();
  const claim = await ctx.claimBuild();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'other',
    reason: 'agent not scoped',
    refusal: { code: 'agent_not_scoped', problem: null, message: 'agent not scoped' },
  });

  await ctx.start(claim);

  const after = await ctx.readAttempt(claim.attempt.id);

  expect([after.state, after.failure, after.refusal]).toStrictEqual([
    'failed',
    'spawn-refused',
    { code: 'agent_not_scoped', problem: null, message: 'agent not scoped' },
  ]);
});

test.each([
  ['capacity', 'host_unavailable: no free slot'],
  ['host-unavailable', 'host_unavailable (econnrefused): connection refused'],
  ['other', 'unknown_target: no such target'],
] as const)('it returns a spawn refused for %s, with its reason', async (cause, reason) => {
  const ctx = await setupTest();
  const claim = await ctx.claimBuild();

  ctx.worker.failNext('start', { kind: 'refused', cause, reason });

  const refusal = await ctx.start(claim);

  expect(refusal).toStrictEqual({
    kind: 'fault',
    fault: 'spawn-refused',
    attempt: claim.attempt.id,
    item: claim.attempt.item,
    cause,
    reason,
  });
});

test('it deletes the attempt of a spawn refused by an unreachable host, and records the refusal', async () => {
  const ctx = await setupTest();
  const claim = await ctx.claimBuild();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  await ctx.start(claim);

  const attempts = await ctx.listAttempts(claim.attempt.item);
  const refusals = await ctx.readCapacityRefusals();

  expect([attempts, refusals.latest?.refusal, refusals.count]).toStrictEqual([
    [],
    { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
    1,
  ]);
});

test.each([
  [1, 5],
  [2, 10],
  [3, 20],
  [4, 40],
  [5, 60],
  [6, 60],
])(
  'it holds the pool for the refusal number %i of an unreachable host in a row for %i seconds',
  async (refusals, holdSeconds) => {
    const ctx = await setupTest();
    let claim = await ctx.claimBuild();

    for (let earlier = 1; earlier < refusals; earlier += 1) {
      ctx.worker.failNext('start', {
        kind: 'refused',
        cause: 'host-unavailable',
        reason: 'host_unavailable (econnrefused): connection refused',
        refusal: {
          code: 'host_unavailable',
          problem: 'econnrefused',
          message: 'connection refused',
        },
      });

      await ctx.start(claim);

      ctx.clock.advance(60_000);

      claim = await ctx.claimStarted();
    }

    ctx.worker.failNext('start', {
      kind: 'refused',
      cause: 'host-unavailable',
      reason: 'host_unavailable (econnrefused): connection refused',
      refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
    });

    await ctx.start(claim);

    const inside = brandSchemas.instant.parse(ctx.clock.now() + holdSeconds * 1000 - 1);
    const atEnd = brandSchemas.instant.parse(ctx.clock.now() + holdSeconds * 1000);

    expect([ctx.backoff.listHeld(inside), ctx.backoff.listHeld(atEnd)]).toStrictEqual([
      claim.attempt.pool === null ? [] : [claim.attempt.pool],
      [],
    ]);
  },
);

test('it starts the hold over at 5 seconds after a spawn that starts a session', async () => {
  const ctx = await setupTest();
  const first = await ctx.claimBuild();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  await ctx.start(first);

  ctx.clock.advance(60_000);

  const second = await ctx.claimStarted();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  await ctx.start(second);

  ctx.clock.advance(60_000);

  const third = await ctx.claimStarted();

  await ctx.start(third);
  await ctx.seedItem({ phase: brandSchemas.phaseName.parse('build') });

  const fourth = await ctx.claimStarted();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  await ctx.start(fourth);

  const inside = brandSchemas.instant.parse(ctx.clock.now() + 4999);
  const atEnd = brandSchemas.instant.parse(ctx.clock.now() + 5000);

  expect([ctx.backoff.listHeld(inside), ctx.backoff.listHeld(atEnd)]).toStrictEqual([
    fourth.attempt.pool === null ? [] : [fourth.attempt.pool],
    [],
  ]);
});

test("it fails the attempt as host-unavailable, with atc's refusal, once the host has refused for over 10 minutes", async () => {
  const ctx = await setupTest();
  const first = await ctx.claimBuild();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  await ctx.start(first);

  ctx.clock.advance(11 * 60_000);

  const second = await ctx.claimStarted();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  const fault = await ctx.start(second);
  const after = await ctx.readAttempt(second.attempt.id);

  expect([after.state, after.failure, after.refusal, fault?.kind]).toStrictEqual([
    'failed',
    'host-unavailable',
    { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
    'fault',
  ]);
});

test('it keeps the attempt of a spawn that an unreachable host refuses just inside 10 minutes', async () => {
  const ctx = await setupTest();
  const first = await ctx.claimBuild();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  await ctx.start(first);

  ctx.clock.advance(10 * 60_000);

  const second = await ctx.claimStarted();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  await ctx.start(second);

  const attempts = await ctx.listAttempts(second.attempt.item);

  expect(attempts).toStrictEqual([]);
});

test('it starts a new hold when a refusal for capacity comes between two refusals of an unreachable host', async () => {
  const ctx = await setupTest();
  const first = await ctx.claimBuild();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  await ctx.start(first);

  ctx.clock.advance(9 * 60_000 + 30_000);

  const second = await ctx.claimStarted();

  ctx.worker.failNext('start', { kind: 'refused', cause: 'capacity', reason: 'no free slot' });

  await ctx.start(second);

  ctx.clock.advance(60_000);

  const third = await ctx.claimStarted();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  await ctx.start(third);

  const attempts = await ctx.listAttempts(third.attempt.item);

  const inside = brandSchemas.instant.parse(ctx.clock.now() + 4999);
  const atEnd = brandSchemas.instant.parse(ctx.clock.now() + 5000);

  expect([
    attempts,
    ctx.backoff.listHeld(inside).length,
    ctx.backoff.listHeld(atEnd),
  ]).toStrictEqual([[], 1, []]);
});

test('it holds the pool for the capacity time of the rules it is given at each claim', async () => {
  const ctx = await setupTest();
  const first = await ctx.claimBuild();

  ctx.worker.failNext('start', { kind: 'refused', cause: 'capacity', reason: 'no free slot' });

  await ctx.start(first);

  ctx.clock.advance(60_000);

  ctx.setRules({
    ...ctx.rules(),
    recovery: { ...ctx.rules().recovery, capacity: { holdSeconds: 15 } },
  });

  const second = await ctx.claimStarted();

  ctx.worker.failNext('start', { kind: 'refused', cause: 'capacity', reason: 'no free slot' });

  await ctx.start(second);

  const inside = brandSchemas.instant.parse(ctx.clock.now() + 14_999);
  const atEnd = brandSchemas.instant.parse(ctx.clock.now() + 15_000);

  expect([ctx.backoff.listHeld(inside).length, ctx.backoff.listHeld(atEnd)]).toStrictEqual([1, []]);
});

test('it holds the pool for the unreachable-host waits of the rules it is given at each claim', async () => {
  const ctx = await setupTest();
  const first = await ctx.claimBuild();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  await ctx.start(first);

  ctx.clock.advance(60_000);

  ctx.setRules({
    ...ctx.rules(),
    recovery: {
      ...ctx.rules().recovery,
      hostUnavailable: { giveUpMinutes: 10, firstWaitSeconds: 2, maxWaitSeconds: 3 },
    },
  });

  const second = await ctx.claimStarted();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  await ctx.start(second);

  const inside = brandSchemas.instant.parse(ctx.clock.now() + 2999);
  const atEnd = brandSchemas.instant.parse(ctx.clock.now() + 3000);

  expect([ctx.backoff.listHeld(inside).length, ctx.backoff.listHeld(atEnd)]).toStrictEqual([1, []]);
});

test('it gives up on an unreachable host after the give-up time of the rules it is given at each claim', async () => {
  const ctx = await setupTest();
  const first = await ctx.claimBuild();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  await ctx.start(first);

  ctx.clock.advance(2 * 60_000);

  ctx.setRules({
    ...ctx.rules(),
    recovery: {
      ...ctx.rules().recovery,
      hostUnavailable: { giveUpMinutes: 1, firstWaitSeconds: 5, maxWaitSeconds: 60 },
    },
  });

  const second = await ctx.claimStarted();

  ctx.worker.failNext('start', {
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): connection refused',
    refusal: { code: 'host_unavailable', problem: 'econnrefused', message: 'connection refused' },
  });

  await ctx.start(second);

  const after = await ctx.readAttempt(second.attempt.id);

  expect([after.state, after.failure]).toStrictEqual(['failed', 'host-unavailable']);
});
