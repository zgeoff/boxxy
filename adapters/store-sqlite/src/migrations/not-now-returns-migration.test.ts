import { expect, onTestFinished, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { buildSQLiteDialect } from '@zgeoff/kysely-bun-sqlite';
import { Kysely } from 'kysely';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { dispatchTablesMigration } from './dispatch-tables-migration.ts';
import { itemsMigration } from './items-migration.ts';
import { notNowReturnsMigration } from './not-now-returns-migration.ts';
import { outboxMigration } from './outbox-migration.ts';

async function setupTest() {
  const sqlite = new Database(':memory:');
  const db = new Kysely<unknown>({ dialect: buildSQLiteDialect(sqlite) });

  onTestFinished(async () => {
    await db.destroy();

    sqlite.close();
  });

  await dispatchTablesMigration.up(db);
  await outboxMigration.up(db);
  await itemsMigration.up(db);

  const store = createSQLiteStore(sqlite);

  return {
    sqlite,
    migrate: () => notNowReturnsMigration.up(db),
    readReturns: (item: string) =>
      store.withTransaction((transaction) => transaction.readReturns(item)),
    readFacts: (after: number) =>
      store.withTransaction((transaction) =>
        transaction.readFacts({ after, through: null, limit: 100 }),
      ),
    readItemFacts: (item: string) =>
      store.withTransaction((transaction) => transaction.readItemFacts(item)),
    readStaleItems: () => store.withTransaction((transaction) => transaction.readStaleItems()),

    seed: {
      // an open item whose stored evaluation is fresh and holds it for the reason
      heldItem: (key: string, reason: string) => {
        sqlite.run(
          `INSERT INTO items (key, type, title, fields, version, flow, filed_by, filed_at, state)
          VALUES (?, 'note', 'A note', '{}', '{"kind":"live"}', 'write',
            '{"by":"person","who":"tester"}', 1000, 'open')`,
          [key],
        );

        sqlite.run(
          `INSERT INTO item_evaluations (item, changes, evaluated_changes, verdict, cause)
          VALUES (?, 4, 4, ?, 1)`,
          [key, JSON.stringify({ kind: 'hold', reason, key: 'draft/1' })],
        );
      },

      // an attempt as an earlier version returned it
      returnedAttempt: (key: string, reason: string | null) => {
        sqlite.run(
          `INSERT INTO attempts (attempt_id, item, item_type, flow, "try", key, step, attempt,
            recipe, version, pool, state, input, return_reason, wanted_at, claimed_at,
            history_at_claim, history_at_return)
          VALUES (?, 'note-1', 'note', 'write', 0, ?, 'draft', 1, 'draft-v1', 'v-1', 'all',
            'returned', '{}', ?, 1000, 2000, 0, 0)`,
          [`at-${key}`, key, reason],
        );
      },

      // a fact as an earlier version stored it, with no detail
      returnedFact: (reason: string) => {
        sqlite.run('INSERT INTO outbox (fact) VALUES (?)', [
          JSON.stringify({
            type: 'attempt.returned',
            item: 'note-1',
            version: 'v-1',
            try: false,
            attempt: {
              itemType: 'note',
              flow: 'write',
              step: 'draft',
              key: 'draft/1',
              attemptId: 'at-1',
              attempt: 1,
            },
            reason,
            usage: { kind: 'reported', models: [], cost: { usd: 0.1, basis: 'list-price' } },
            at: '2026-12-08T09:30:00.000Z',
          }),
        ]);
      },

      // a sink that took each fact up to the sequence
      sentThrough: (sequence: number) => {
        sqlite.run(
          "INSERT INTO outbox_cursors (kind, name, sequence) VALUES ('sink', 'record', ?)",
          [sequence],
        );
      },
    },
  };
}

test('it keeps each old reason of a worker that could run nothing as the detail of a not-now return', async () => {
  const ctx = await setupTest();

  ctx.seed.returnedAttempt('draft/1', 'capacity');
  ctx.seed.returnedAttempt('draft/2', 'host-unavailable');
  ctx.seed.returnedAttempt('draft/3', 'usage-limit');
  ctx.seed.returnedAttempt('draft/4', 'lost');
  ctx.seed.returnedAttempt('draft/5', null);

  await ctx.migrate();

  const returns = await ctx.readReturns('note-1');

  expect(returns).toStrictEqual({
    'draft/1': { lostCount: 0, lastReason: 'not-now', lastDetail: 'capacity' },
    'draft/2': { lostCount: 0, lastReason: 'not-now', lastDetail: 'host-unavailable' },
    'draft/3': { lostCount: 0, lastReason: 'not-now', lastDetail: 'usage-limit' },
    'draft/4': { lostCount: 1, lastReason: 'lost', lastDetail: null },
    'draft/5': { lostCount: 0, lastReason: null, lastDetail: null },
  });
});

test('it rewrites the reason and the detail of an undelivered fact, and nothing else in it', async () => {
  const ctx = await setupTest();

  ctx.seed.returnedFact('lost');
  ctx.seed.sentThrough(1);
  ctx.seed.returnedFact('usage-limit');

  await ctx.migrate();

  const facts = await ctx.readFacts(1);

  expect(facts).toStrictEqual([
    {
      sequence: 2,
      type: 'attempt.returned',
      item: 'note-1',
      version: 'v-1',
      try: false,
      attempt: {
        itemType: 'note',
        flow: 'write',
        step: 'draft',
        key: 'draft/1',
        attemptId: 'at-1',
        attempt: 1,
      },
      reason: 'not-now',
      detail: 'usage-limit',
      usage: { kind: 'reported', models: [], cost: { usd: 0.1, basis: 'list-price' } },
      at: '2026-12-08T09:30:00.000Z',
    },
  ]);
});

test('it keeps the delivered facts of an item readable', async () => {
  const ctx = await setupTest();

  ctx.seed.returnedFact('capacity');
  ctx.seed.returnedFact('host-unavailable');
  ctx.seed.returnedFact('usage-limit');
  ctx.seed.returnedFact('lost');
  ctx.seed.sentThrough(4);

  await ctx.migrate();

  const facts = await ctx.readItemFacts('note-1');

  expect(facts).toStrictEqual([
    expect.objectContaining({ sequence: 1, reason: 'not-now', detail: 'capacity' }),
    expect.objectContaining({ sequence: 2, reason: 'not-now', detail: 'host-unavailable' }),
    expect.objectContaining({ sequence: 3, reason: 'not-now', detail: 'usage-limit' }),
    expect.objectContaining({ sequence: 4, reason: 'lost', detail: null }),
  ]);
});

test.each([
  { reason: 'returns used up: capacity' },
  { reason: 'returns used up: host-unavailable' },
  { reason: 'returns used up: usage-limit' },

  // the newest return was lost, and the count can hold returns of the other reasons
  { reason: 'returns used up: lost' },

  // the store recorded no reason for the newest return
  { reason: 'returns used up' },
])('it has an item held with "$reason" evaluated again', async (row) => {
  const ctx = await setupTest();

  ctx.seed.heldItem('note-1', row.reason);

  await ctx.migrate();

  const stale = await ctx.readStaleItems();

  expect(stale).toStrictEqual(['note-1']);
});

test('it leaves an item held for another reason as it was', async () => {
  const ctx = await setupTest();

  ctx.seed.heldItem('note-1', 'attempts used up');

  await ctx.migrate();

  const stale = await ctx.readStaleItems();

  expect(stale).toStrictEqual([]);
});
