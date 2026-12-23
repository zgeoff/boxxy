import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

// The path of the nearest `.git` in the folder or above it, or null for a folder outside any repo. It is a file
// in a linked worktree.
export function readGitEntryPath(folder: string): string | null {
  const entry = join(folder, '.git');

  if (existsSync(entry)) {
    return entry;
  }

  const parent = dirname(folder);

  return parent === folder ? null : readGitEntryPath(parent);
}
