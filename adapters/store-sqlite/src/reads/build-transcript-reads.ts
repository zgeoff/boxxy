import type { TranscriptStoreReader } from '@boxxy/model';
import type { Kysely } from 'kysely';
import { parseStoreRow } from '../codecs/parse-store-row.ts';
import type { StoreDatabase } from '../types.ts';

export function buildTranscriptReads(db: Kysely<StoreDatabase>): TranscriptStoreReader {
  return {
    listSessionAttempts: async (session) => {
      const rows = await db
        .selectFrom('attempts')
        .selectAll()
        .where('atc_session', '=', session)
        .orderBy('claimed_at')
        .orderBy('id')
        .execute();

      return rows.map((row) => parseStoreRow('attempts', row));
    },
    readAttemptTranscript: async (attempt) => {
      const row = await db
        .selectFrom('attempt_transcripts')
        .selectAll()
        .where('attempt', '=', attempt)
        .executeTakeFirst();

      return row === undefined ? null : parseStoreRow('attempt_transcripts', row);
    },
  };
}
