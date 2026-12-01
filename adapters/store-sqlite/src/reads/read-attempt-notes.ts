import type { AttemptId, AttemptNoteRow } from '@boxxy/model';
import type { Kysely } from 'kysely';
import { parseStoreRow } from '../codecs/parse-store-row.ts';
import type { StoreDatabase } from '../types.ts';

// the attempt's progress notes, oldest first
export async function readAttemptNotes(
  db: Kysely<StoreDatabase>,
  attempt: AttemptId,
): Promise<AttemptNoteRow[]> {
  const rows = await db
    .selectFrom('attempt_notes')
    .selectAll()
    .where('attempt', '=', attempt)
    .orderBy('seq')
    .execute();

  return rows.map((row) => parseStoreRow('attempt_notes', row));
}
