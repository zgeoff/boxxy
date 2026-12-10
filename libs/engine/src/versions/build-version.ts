import { hashBytes } from '@boxxy/content-hash';
import type { Bundler } from '@boxxy/model';
import type { Result } from '../types.ts';
import type { Built, VersionSource } from './types.ts';

// The one build function: the CLI, CI and the server all call it, so each gets the same hash for
// the same files.
export async function buildVersion(
  files: VersionSource['files'],
  bundler: Bundler,
): Promise<Result<Built, readonly string[]>> {
  const bundled = await bundler.bundle(files);

  if (!bundled.ok) {
    return bundled;
  }

  return { ok: true, value: { bundle: bundled.value, hash: hashBytes(bundled.value) } };
}
