import type { TranscriptRead, TranscriptRow } from '@boxxy/model';

// Every row of a transcript read, page by page; null when the read holds no rows to read.
export function readTranscriptRows(read: TranscriptRead): Promise<TranscriptRow[] | null> {
  return read.kind === 'read' ? Array.fromAsync(read.rows) : Promise.resolve(null);
}
