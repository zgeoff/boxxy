import { isRecord } from '@zgeoff/std';

// The version in the CLI package's manifest, or `0.0.0` when the manifest names none.
export async function readCLIVersion(): Promise<string> {
  const manifest: unknown = await Bun.file(new URL('../package.json', import.meta.url)).json();

  return isRecord(manifest) ? String(manifest['version']) : '0.0.0';
}
