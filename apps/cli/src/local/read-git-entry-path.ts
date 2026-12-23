import { lstatSync } from 'node:fs';
import { dirname, join } from 'node:path';

// The path of the nearest `.git` in the folder or above it, or null for a folder outside any repo. It is a file
// in a linked worktree, and a link whose target is missing still counts.
export function readGitEntryPath(folder: string): string | null {
  const entry = join(folder, '.git');

  if (lstatSync(entry, { throwIfNoEntry: false }) !== undefined) {
    return entry;
  }

  const parent = dirname(folder);

  return parent === folder ? null : readGitEntryPath(parent);
}
