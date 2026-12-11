import { expect, test } from 'bun:test';
import invariant from 'tiny-invariant';
import { createDrafts } from './create-drafts.ts';

function setupTest() {
  return { drafts: createDrafts() };
}

test('it puts a draft that expires 24 hours after the put', () => {
  const ctx = setupTest();
  const draft = ctx.drafts.put('owner', 'b3a9', 1000);

  expect(draft).toStrictEqual({
    id: expect.stringMatching(/^d_[0-9a-f]{12}$/u),
    owner: 'owner',
    version: 'b3a9',
    expiresAt: 1000 + 86_400_000,
  });
});

test('it gives back the same draft for a second put of the same version by the same owner', () => {
  const ctx = setupTest();
  const first = ctx.drafts.put('owner', 'b3a9', 1000);
  const second = ctx.drafts.put('owner', 'b3a9', 2000);

  expect(second).toBe(first);
});

test("it lists only the owner's drafts that have not expired", () => {
  const ctx = setupTest();

  ctx.drafts.put('owner', 'b3a9', 0);

  const fresh = ctx.drafts.put('owner', 'c4d1', 50_000_000);

  ctx.drafts.put('agent-7', 'e5f2', 50_000_000);

  invariant(fresh, 'the put found the server full');

  expect(ctx.drafts.list('owner', 90_000_000)).toStrictEqual([fresh]);
});

test("it finds no draft under another owner's id, or once the draft has expired", () => {
  const ctx = setupTest();
  const draft = ctx.drafts.put('owner', 'b3a9', 0);

  invariant(draft, 'the put found the server full');

  expect({
    own: ctx.drafts.find(draft.id, 'owner', 1000),
    other: ctx.drafts.find(draft.id, 'agent-7', 1000),
    expired: ctx.drafts.find(draft.id, 'owner', 86_400_000),
  }).toStrictEqual({ own: draft, other: null, expired: null });
});

test('it is full at 20 drafts that have not expired, and not once one expires', () => {
  const ctx = setupTest();

  ctx.drafts.put('owner', 'v0', 0);

  for (const index of Array.from({ length: 19 }, (_, offset) => offset + 1)) {
    ctx.drafts.put('agent-7', `v${index}`, 1000);
  }

  expect({
    full: ctx.drafts.isFull(2000),
    afterExpiry: ctx.drafts.isFull(86_400_000),
  }).toStrictEqual({ full: true, afterExpiry: false });
});

test('it puts no draft past 20 that have not expired, and puts one again once one expires', () => {
  const ctx = setupTest();

  ctx.drafts.put('owner', 'v0', 0);

  for (const index of Array.from({ length: 19 }, (_, offset) => offset + 1)) {
    ctx.drafts.put('owner', `v${index}`, 1000);
  }

  expect({
    full: ctx.drafts.put('owner', 'v20', 2000),
    afterExpiry: ctx.drafts.put('owner', 'v20', 86_400_000),
  }).toStrictEqual({ full: null, afterExpiry: expect.objectContaining({ version: 'v20' }) });
});

test("it marks a try expired once its draft expires, and keeps it so after the draft's expiry is written", () => {
  const ctx = setupTest();
  const draft = ctx.drafts.put('owner', 'b3a9', 0);

  invariant(draft, 'the put found the server full');

  ctx.drafts.addTry(draft.id, 't_1');

  const before = ctx.drafts.isTryExpired('t_1', 1000);
  const expired = ctx.drafts.isTryExpired('t_1', 86_400_000);

  ctx.drafts.remove(draft.id);

  expect({
    before,
    expired,
    removed: ctx.drafts.isTryExpired('t_1', 86_400_000),
    unknown: ctx.drafts.isTryExpired('t_9', 86_400_000),
  }).toStrictEqual({ before: false, expired: true, removed: true, unknown: false });
});

test('it collects each expired draft with its tries, after a list and a put, until it is removed', () => {
  const ctx = setupTest();
  const old = ctx.drafts.put('owner', 'b3a9', 0);
  const fresh = ctx.drafts.put('owner', 'c4d1', 50_000_000);

  invariant(old && fresh, 'the put found the server full');

  ctx.drafts.addTry(old.id, 't_1');
  ctx.drafts.addTry(fresh.id, 't_2');
  ctx.drafts.addTry(old.id, 't_3');
  ctx.drafts.list('owner', 90_000_000);
  ctx.drafts.put('owner', 'e5f2', 90_000_000);

  const expired = ctx.drafts.collectExpired(90_000_000);

  ctx.drafts.remove(old.id);

  expect({ expired, afterRemove: ctx.drafts.collectExpired(90_000_000) }).toStrictEqual({
    expired: [{ draft: old, tries: ['t_1', 't_3'] }],
    afterRemove: [],
  });
});
