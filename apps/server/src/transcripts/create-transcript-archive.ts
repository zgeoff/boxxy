import { randomUUID } from 'node:crypto';
import { constants, createWriteStream } from 'node:fs';
import type { FileHandle } from 'node:fs/promises';
import { mkdir, open, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Gunzip } from 'node:zlib';
import { createGunzip, createGzip } from 'node:zlib';
import type {
  ArchiveFile,
  TranscriptArchive,
  TranscriptArchiveInput,
  TranscriptHeader,
  TranscriptRow,
} from '@boxxy/model';
import { brandSchemas, sessionRecordSchema, transcriptRowSchema } from '@boxxy/model';
import { z } from 'zod';

interface WriteCounts {
  rows: number;
}

// The archive in a folder beside the store file: one gzipped JSONL file per atc session, named
// `<atc session id>.jsonl.gz`. The first line is the header; each later line is one transcript row.
// The folder and its files are its owner's alone.
export function createTranscriptArchive(folder: string): TranscriptArchive {
  return {
    write: async (archive) => {
      const path = `${toPlainName(archive.header.atcSession)}.jsonl.gz`;

      await mkdir(folder, { recursive: true, mode: 0o700 });

      // a rename within one folder replaces the file whole, so a reader never sees half a file
      const temp = join(folder, `.${path}.${randomUUID()}.tmp`);
      const counts: WriteCounts = { rows: 0 };

      try {
        await pipeline(
          Readable.from(readLines(archive, counts)),
          createGzip(),
          createWriteStream(temp, { flags: 'wx', mode: 0o600 }),
        );

        const stats = await stat(temp);

        await rename(temp, join(folder, path));

        return { path, bytes: stats.size, rows: counts.rows };
      } catch (error) {
        await rm(temp, { force: true });

        throw error;
      }
    },
    read: async (path) => {
      const handle = await openOrNull(join(folder, toPlainName(path)));

      return handle === null ? null : readFile(handle);
    },
  };
}

// atc's session ids are plain names; anything else could name a file outside the folder
function toPlainName(name: string): string {
  if (!/^[\w.-]+$/u.test(name) || name.startsWith('.')) {
    throw new Error(`the transcript name ${JSON.stringify(name)} is no plain file name`);
  }

  return name;
}

// the rows may come from the worker, a page at a time, as the gzip asks for them
async function* readLines(
  archive: TranscriptArchiveInput,
  counts: WriteCounts,
): AsyncGenerator<string> {
  yield `${JSON.stringify(archive.header)}\n`;

  for await (const row of archive.rows) {
    counts.rows += 1;
    yield `${JSON.stringify(row)}\n`;
  }
}

async function openOrNull(path: string): Promise<FileHandle | null> {
  try {
    // a symlink at the path could name a file outside the folder
    return await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }
}

const headerSchema: z.ZodType<TranscriptHeader> = z.object({
  atcSession: brandSchemas.atcSessionId,
  record: sessionRecordSchema.nullable(),
  exitDetail: z.string().nullable(),
});

// reads the header now, and each row only as the caller iterates, so no file is held whole
async function readFile(handle: FileHandle): Promise<ArchiveFile> {
  const lines = readFileLines(handle);

  try {
    const first = await lines.next();

    if (first.done === true) {
      throw new Error('the transcript file holds no header');
    }

    return { header: headerSchema.parse(JSON.parse(first.value)), rows: readRows(lines) };
  } catch (error) {
    await lines.return(undefined);

    throw error;
  }
}

// the file's lines, which closes the file once the lines end, throw or are left early
async function* readFileLines(handle: FileHandle): AsyncGenerator<string> {
  const file = handle.createReadStream({ autoClose: false });
  const text = createGunzip();
  const piped = runGunzip(file, text);
  const lines = createInterface({ input: text, crlfDelay: Infinity });

  try {
    for await (const line of lines) {
      if (line !== '') {
        yield line;
      }
    }

    const failure = await piped;

    if (failure !== null) {
      throw failure;
    }
  } finally {
    lines.close();
    text.destroy();
    file.destroy();

    await handle.close();
  }
}

// The pipeline ends the lines on a file error, such as a folder at the path, and answers the error,
// or null, so a reader that stops early leaves no rejection unhandled.
async function runGunzip(file: Readable, text: Gunzip): Promise<Error | null> {
  try {
    await pipeline(file, text);

    return null;
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
}

async function* readRows(lines: AsyncGenerator<string>): AsyncGenerator<TranscriptRow> {
  for await (const line of lines) {
    yield transcriptRowSchema.parse(JSON.parse(line));
  }
}
