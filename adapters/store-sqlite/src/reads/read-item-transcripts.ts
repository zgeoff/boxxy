import type { AttemptTranscriptRow, ItemId } from '@boxxy/model';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import { parseStoreRow } from '../codecs/parse-store-row.ts';
import type { StoreDatabase } from '../types.ts';

// the transcript row of each attempt of the item that has one, in the order of the attempts
export async function readItemTranscripts(
  db: Kysely<StoreDatabase>,
  item: ItemId,
): Promise<AttemptTranscriptRow[]> {
  const rows = await db
    .selectFrom('attempt_transcripts')
    .innerJoin('attempts', 'attempts.id', 'attempt_transcripts.attempt')
    .selectAll('attempt_transcripts')
    .where('attempts.item', '=', item)
    .orderBy('attempts.claimed_at')
    .orderBy(sql`attempts.rowid`)
    .execute();

  return rows.map((row) => parseStoreRow('attempt_transcripts', row));
}
