import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { SourceFiles } from '../types.ts';

// The deployment's source files under the root, path to bytes. A folder or file whose name starts
// with a dot, and every `node_modules` folder, are left out.
export async function readWorkingTree(root: string): Promise<SourceFiles> {
  const paths = await readPaths(root, '');

  const files = await Promise.all(
    paths.map(async (relative) => {
      const bytes = await Bun.file(path.join(root, relative)).bytes();

      return [relative, bytes] as const;
    }),
  );

  return new Map(files);
}

async function readPaths(root: string, folder: string): Promise<string[]> {
  const entries = await readdir(path.join(root, folder), { withFileTypes: true });

  const kept = entries
    .filter((entry) => !entry.name.startsWith('.') && entry.name !== 'node_modules')
    .toSorted((left, right) => (left.name < right.name ? -1 : 1));

  const nested = await Promise.all(
    kept.map(async (entry) => {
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
