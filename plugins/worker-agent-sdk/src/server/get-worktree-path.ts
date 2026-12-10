import { join } from 'node:path';

export function getWorktreePath(root: string, attemptID: string): string {
  return join(root, 'worktrees', attemptID);
}
