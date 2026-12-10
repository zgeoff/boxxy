import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { getSessionRecordPath } from './get-session-record-path.ts';
import type { SessionRecord } from './types.ts';

// Written when a session starts and again at each result, so the attempt that continues the
// session subtracts the totals of the session's latest result from its own.
export async function writeSessionRecord(
  root: string,
  sessionID: string,
  record: SessionRecord,
): Promise<void> {
  const path = getSessionRecordPath(root, sessionID);

  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(record));
}
