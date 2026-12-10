import type { DeploymentFileRef, PutFault, Result } from '@boxxy/engine';

// Each path a recipe names, read from the source: a file as itself, a folder as each file under it.
// A path the source lacks is a `missing-deployment-file` fault.
export function collectVersionFiles(
  refs: readonly DeploymentFileRef[],
  source: ReadonlyMap<string, Uint8Array>,
): Result<ReadonlyMap<string, string>, readonly PutFault[]> {
  const decoder = new TextDecoder();
  const files = new Map<string, string>();

  const faults: PutFault[] = [];

  for (const ref of refs) {
    const folder = `${ref.path.replace(/\/+$/u, '')}/`;
    const named = [...source].filter(([path]) => path === ref.path || path.startsWith(folder));

    if (named.length === 0) {
      faults.push({ kind: 'missing-deployment-file', recipe: ref.recipe, path: ref.path });
    }

    for (const [path, bytes] of named) {
      files.set(path, decoder.decode(bytes));
    }
  }

  return faults.length > 0 ? { ok: false, failure: faults } : { ok: true, value: files };
}
