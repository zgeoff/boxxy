import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { SourceFiles } from '../types.ts';

// The paths git keeps under the root, relative to it, tracked or untracked but never ignored; null
// when the root is in no git repo.
export type ReadGitPaths = (root: string) => Promise<readonly string[] | null>;

// The deployment's source files under the root, path to bytes. A file git ignores, a folder or file
// whose name starts with a dot, and every `node_modules` folder are left out. Outside a git repo,
// every other file under the root is read.
export async function readWorkingTree(
  root: string,
  readGitPaths: ReadGitPaths,
): Promise<SourceFiles> {
  const gitPaths = await readGitPaths(root);

  const listed = gitPaths === null ? await readPaths(root, '') : gitPaths;

  const kept = listed
    .filter((relative) => relative.split('/').every((name) => isKeptName(name)))
    .toSorted();

  const files = await Promise.all(
    kept.map(async (relative) => {
      const file = Bun.file(path.join(root, relative));

      const exists = await file.exists();

      // git lists a tracked file that the working tree has deleted
      if (!exists) {
        return [];
      }

      const bytes = await file.bytes();

      return [[relative, bytes] as const];
    }),
  );

  return new Map(files.flat());
}

async function readPaths(root: string, folder: string): Promise<string[]> {
  const entries = await readdir(path.join(root, folder), { withFileTypes: true });

  const nested = await Promise.all(
    entries
      .filter((entry) => isKeptName(entry.name))
      .map(async (entry) => {
        const relative = folder === '' ? entry.name : `${folder}/${entry.name}`;

        if (entry.isDirectory()) {
          const below = await readPaths(root, relative);

          return below;
        }

        return entry.isFile() ? [relative] : [];
      }),
  );

  return nested.flat();
}

function isKeptName(name: string): boolean {
  return !name.startsWith('.') && name !== 'node_modules';
}
