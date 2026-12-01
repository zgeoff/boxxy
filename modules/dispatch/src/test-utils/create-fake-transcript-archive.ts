import type { TranscriptArchive, TranscriptHeader, TranscriptRow } from '@boxxy/model';
import { buildMockRowStream } from './build-mock-row-stream.ts';

export interface FakeTranscriptFile {
  readonly header: TranscriptHeader;
  readonly rows: readonly TranscriptRow[];
}

export interface FakeTranscriptArchive extends TranscriptArchive {
  // the files the archive holds, by path
  readonly files: ReadonlyMap<string, FakeTranscriptFile>;

  // the next write throws the error and writes nothing
  failNextWrite: (error: Error) => void;
}

// The archive in memory. A file's bytes are those of its JSONL text, not gzipped.
export function createFakeTranscriptArchive(): FakeTranscriptArchive {
  const files = new Map<string, FakeTranscriptFile>();

  let failure: Error | null = null;

  return {
    files,
    write: async (archive) => {
      if (failure !== null) {
        const error = failure;

        failure = null;
        throw error;
      }

      const rows = await Array.fromAsync(archive.rows);

      const path = `${archive.header.atcSession}.jsonl.gz`;
      const text = [archive.header, ...rows].map((line) => JSON.stringify(line)).join('\n');

      files.set(path, { header: archive.header, rows });

      return { path, bytes: Buffer.byteLength(text), rows: rows.length };
    },
    read: (path) => {
      const file = files.get(path);
      const read = file === undefined ? null : { header: file.header, rows: readRows(file.rows) };

      return Promise.resolve(read);
    },
    failNextWrite: (error) => {
      failure = error;
    },
  };
}

function readRows(rows: readonly TranscriptRow[]): AsyncIterable<TranscriptRow> {
  return buildMockRowStream(rows);
}
