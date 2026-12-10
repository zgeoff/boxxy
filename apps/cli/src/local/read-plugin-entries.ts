import path from 'node:path';
import { isRecord } from '@zgeoff/std';

// The evaluator answers these itself, so the bundle never holds them.
const sharedModules = new Set(['@boxxy/kit', 'zod']);

// Each package in the deployment's `dependencies` that resolves from its root, as a plug-in a
// deployment may import: package name to the file of its declaration entry.
export async function readPluginEntries(root: string): Promise<ReadonlyMap<string, string>> {
  const manifest = Bun.file(path.join(root, 'package.json'));

  if (!(await manifest.exists())) {
    return new Map();
  }

  const parsed: unknown = await manifest.json();

  const dependencies = isRecord(parsed) ? parsed['dependencies'] : undefined;

  const names = isRecord(dependencies)
    ? Object.keys(dependencies).filter((name) => !sharedModules.has(name))
    : [];

  return new Map(
    names.flatMap((name) => {
      try {
        return [[name, Bun.resolveSync(name, root)] as const];
      } catch {
        return [];
      }
    }),
  );
}
