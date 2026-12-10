import { join } from 'node:path';

export function getSessionRecordPath(root: string, sessionID: string): string {
  return join(root, 'sessions', `${sessionID}.json`);
}
