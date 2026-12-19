import type { GoingKey, SentReport, StoreTransaction, StoredItem } from '@boxxy/dispatch';
import { itemFiledSchema } from '@boxxy/model';
import type { ItemVersion } from '@boxxy/model';
import { isRecord } from '@zgeoff/std';
import { sql } from 'kysely';
import type { ExpressionBuilder, Kysely, Selectable } from 'kysely';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { parseJSON } from '../parse-json.ts';
import type { StoreTables } from '../types.ts';
import { writeChange } from '../write-change.ts';
import { writeHistoryRow } from '../write-history-row.ts';

type ItemCalls = Pick<
  StoreTransaction,
  | 'writeItem'
  | 'readItem'
  | 'readItems'
  | 'writeItemEdit'
  | 'writeItemEnd'
  | 'writeLiveChange'
  | 'readStaleItems'
  | 'readAwaitingItems'
  | 'readCause'
  | 'readFilings'
  | 'readGoing'
>;

const openStates = ['starting', 'reconciling', 'running', 'closing'] as const;

const awaitingRowSchema = z.object({
  key: z.string(),
  message: z.string(),
  report: z.string().nullable(),
});

// The store's calls on items, inside one transaction.
export function buildItemCalls(db: Kysely<StoreTables>): ItemCalls {
  return {
    writeItem: async (item) => {
      await db
        .insertInto('items')
        .values({
          key: item.key,
          type: item.type,
          title: item.title,
          body: item.body,
          fields: JSON.stringify(item.fields),
          version: JSON.stringify(item.version),
          flow: item.flow,
          filed_by: JSON.stringify(item.filedBy),
          try: item.try,
          filed_at: item.filedAt,
          state: 'open',
          copy: item.copy === null ? null : JSON.stringify(item.copy),
        })
        .execute();

      await writeChange(db, item.key);
    },

    readItem: async (key) => {
      const row = await db
        .selectFrom('items')
        .selectAll()
        .where('key', '=', key)
        .executeTakeFirst();

      return row === undefined ? null : toStoredItem(row);
    },

    readItems: async (read) => {
      let query = db.selectFrom('items').selectAll().orderBy('filed_at').orderBy('key');

      if (read.type !== undefined) {
        query = query.where('type', '=', read.type);
      }

      if (read.live !== undefined) {
        const state = read.live ? 'open' : 'ended';

        query = query.where('state', '=', state);
      }

      if (read.source !== undefined) {
        query = query.where(buildSourceFilter(read.source));
      }

      const rows = await query.execute();

      return rows.map((row) => toStoredItem(row));
    },

    writeItemEdit: async (edit) => {
      await db
        .updateTable('items')
        .set({
          ...(edit.title !== undefined && { title: edit.title }),
          ...(edit.body !== undefined && { body: edit.body }),
          ...(edit.fields !== undefined && { fields: JSON.stringify(edit.fields) }),
        })
        .where('key', '=', edit.key)
        .execute();

      await writeChange(db, edit.key);
    },

    writeItemEnd: async (end) => {
      await db
        .updateTable('items')
        .set({
          state: 'ended',
          end_reason: end.reason,
          end_value: JSON.stringify(end.value ?? null),
        })
        .where('key', '=', end.key)
        .execute();

      await db.deleteFrom('wanted_runs').where('item', '=', end.key).execute();

      const open = await db
        .selectFrom('item_evaluations')
        .innerJoin('items', 'items.key', 'item_evaluations.item')
        .select(['item_evaluations.item', 'item_evaluations.filings'])
        .where('items.state', '=', 'open')
        .where('item_evaluations.filings', 'is not', null)
        .orderBy('item_evaluations.item')
        .execute();

      const parents = open.filter(
        (row) => row.filings !== null && parseFilings(row.filings).includes(end.key),
      );

      for (const parent of parents) {
        await writeHistoryRow(db, {
          item: parent.item,
          kind: 'filed-item-ended',
          key: end.key,
          reason: end.reason,
          value: JSON.stringify(end.value ?? null),
        });
      }
    },

    writeLiveChange: async (version) => {
      const items = await db
        .selectFrom('items')
        .innerJoin('item_evaluations', 'item_evaluations.item', 'items.key')
        .select('items.key')
        .where('items.state', '=', 'open')
        .where('items.version', '=', JSON.stringify({ kind: 'live' }))
        .where('item_evaluations.version', '!=', version)
        .execute();

      for (const item of items) {
        await writeChange(db, item.key);
      }
    },

    readStaleItems: async () => {
      const rows = await db
        .selectFrom('items')
        .innerJoin('item_evaluations', 'item_evaluations.item', 'items.key')
        .select('items.key')
        .where('items.state', '=', 'open')
        .whereRef('item_evaluations.changes', '!=', 'item_evaluations.evaluated_changes')
        .orderBy('items.filed_at')
        .orderBy('items.key')
        .execute();

      return rows.map((row) => row.key);
    },

    readAwaitingItems: async (item) => {
      const read = await buildAwaitingRead(item ?? null).execute(db);

      return read.rows.map((each) => {
        const row = awaitingRowSchema.parse(each);

        return {
          item: row.key,
          message: row.message,
          report: row.report === null ? null : toSentReport(row.report),
        };
      });
    },

    readCause: async (item) => {
      const row = await db
        .selectFrom('item_evaluations')
        .select('cause')
        .where('item', '=', item)
        .executeTakeFirst();

      return row?.cause ?? null;
    },

    readFilings: (item) => readFilings(db, item),

    readGoing: async (item) => {
      const attempts = await db
        .selectFrom('attempts')
        .select(['key', 'step'])
        .where('item', '=', item)
        .where('state', 'in', openStates)
        .orderBy('claimed_at')
        .execute();

      const filings = await readFilings(db, item);

      const filed =
        filings.length === 0
          ? []
          : await db
              .selectFrom('items')
              .select(['key', 'type'])
              .where('key', 'in', filings)
              .where('state', '=', 'open')
              .orderBy('key')
              .execute();

      const going: GoingKey[] = [
        ...attempts.map((attempt) => ({
          key: attempt.key,
          effect: { kind: 'step', step: attempt.step } as const,
        })),
        ...filed.map((row) => ({
          key: row.key,
          effect: { kind: 'file', itemType: row.type } as const,
        })),
      ];

      return going;
    },
  };
}

const itemVersionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('live') }),
  z.object({ kind: z.literal('pinned'), version: z.string() }),
]);

const filedBySchema = itemFiledSchema.unwrap().shape.filedBy;

const copySchema = z.object({
  from: z.string(),
  at: z.string(),
  through: z.number().int(),
  rerun: z.record(z.string(), z.string()).nullable(),
});

function toStoredItem(row: Selectable<StoreTables['items']>): StoredItem {
  const fields = parseJSON(row.fields);

  invariant(isRecord(fields), `the fields of the item ${row.key} are no JSON object`);

  const version: ItemVersion = itemVersionSchema.parse(parseJSON(row.version));

  return {
    key: row.key,
    type: row.type,
    title: row.title,
    body: row.body,
    fields,
    version,
    flow: row.flow,
    filedBy: filedBySchema.parse(parseJSON(row.filed_by)),
    try: row.try,
    filedAt: row.filed_at,
    copy: row.copy === null ? null : copySchema.parse(parseJSON(row.copy)),
    ended: toItemEnd(row),
  };
}

function toItemEnd(row: Selectable<StoreTables['items']>): StoredItem['ended'] {
  if (row.state === 'open') {
    return null;
  }

  invariant(
    row.end_reason !== null && row.end_value !== null,
    `the ended item ${row.key} has no end`,
  );

  return { reason: row.end_reason, value: parseJSON(row.end_value) };
}

// the items whose `filed_by` is the source of this name
function buildSourceFilter(source: string) {
  return (eb: ExpressionBuilder<StoreTables, 'items'>) => {
    const by = eb.fn('json_extract', ['filed_by', eb.val('$.by')]);
    const name = eb.fn('json_extract', ['filed_by', eb.val('$.source')]);

    return eb.and([eb(by, '=', 'source'), eb(name, '=', source)]);
  };
}

const filingsSchema = z.array(z.string());

function parseFilings(text: string): string[] {
  return filingsSchema.parse(parseJSON(text));
}

// Each message each open item awaits, or one item's, with the item's newest `report.sent` fact as
// JSON text, or null, up to the bound its wait keeps in `awaits_through`. The unary plus drops the
// key's text affinity, which would keep SQLite off the outbox's index by item.
function buildAwaitingRead(item: string | null) {
  return sql`
    SELECT items.key AS key, awaited.value AS message, (
      SELECT fact FROM outbox
      WHERE json_extract(fact, '$.item') = +items.key
        AND json_extract(fact, '$.type') = 'report.sent'
        AND sequence <= coalesce(
          (SELECT bound.value FROM json_each(item_evaluations.awaits_through) AS bound
            WHERE bound.key = awaited.value),
          sequence
        )
      ORDER BY sequence DESC
      LIMIT 1
    ) AS report
    FROM items
    JOIN item_evaluations ON item_evaluations.item = items.key
    JOIN json_each(item_evaluations.awaits) AS awaited
    WHERE items.state = 'open' ${item === null ? sql`` : sql`AND items.key = ${item}`}
    ORDER BY items.filed_at, items.key, awaited.key
  `;
}

const sentReportSchema = z.object({ key: z.string(), report: z.string(), value: z.unknown() });

function toSentReport(fact: string): SentReport {
  const sent = sentReportSchema.parse(parseJSON(fact));

  return { key: sent.key, name: sent.report, value: sent.value ?? null };
}

// an item with no stored evaluation filed nothing
async function readFilings(db: Kysely<StoreTables>, item: string): Promise<string[]> {
  const row = await db
    .selectFrom('item_evaluations')
    .select('filings')
    .where('item', '=', item)
    .executeTakeFirst();

  return row?.filings === null || row?.filings === undefined ? [] : parseFilings(row.filings);
}
