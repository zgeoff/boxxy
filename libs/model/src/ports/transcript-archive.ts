import type { TranscriptHeader, TranscriptRow } from '../transcripts/types.ts';

// Where the transcripts of forgotten sessions are kept, one file per atc session.
export interface TranscriptArchive {
  // Writes the session's file from the rows as they arrive, in place of one already there. Throws
  // when the write fails or the rows throw, and leaves no file of its own behind.
  write: (archive: TranscriptArchiveInput) => Promise<SavedArchive>;

  // the file at the path, its rows read only as they are iterated; null when no file is there
  read: (path: string) => Promise<ArchiveFile | null>;
}

export interface TranscriptArchiveInput {
  readonly header: TranscriptHeader;
  readonly rows: AsyncIterable<TranscriptRow> | Iterable<TranscriptRow>;
}

// `path` is relative to the transcripts folder, and `bytes` is the size of the gzipped file
export interface SavedArchive {
  readonly path: string;
  readonly bytes: number;
  readonly rows: number;
}

// A reader that stops iterating `rows` early closes the file.
export interface ArchiveFile {
  readonly header: TranscriptHeader;
  readonly rows: AsyncIterable<TranscriptRow>;
}
