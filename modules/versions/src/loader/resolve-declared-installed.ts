import type { Installed } from '@boxxy/engine';
import { isRecord } from '@zgeoff/std';
import { makeDeploymentLoader } from './make-deployment-loader.ts';

const kinds = ['workers', 'functions', 'processes', 'reporters'] as const;

// The workers, functions, processes and reporters that the bundle's own plug-ins declare, as if a
// server install hosted each of them. A bundle that fails to load declares none, and the check
// reports the failed load.
export async function resolveDeclaredInstalled(bundle: Uint8Array): Promise<Installed> {
  const loaded = await makeDeploymentLoader(bundle)();

  const value = loaded.ok ? loaded.value : null;
  const plugins = isRecord(value) && Array.isArray(value['plugins']) ? value['plugins'] : [];

  const [workers = [], functions = [], processes = [], reporters = []] = kinds.map((kind) =>
    plugins.flatMap((plugin: unknown) => {
      const declared = isRecord(plugin) ? plugin[kind] : undefined;

      return collectNames(declared);
    }),
  );

  return { workers, functions, processes, reporters };
}

function collectNames(declared: unknown): string[] {
  if (!Array.isArray(declared)) {
    return [];
  }

  return declared.flatMap((part: unknown) =>
    isRecord(part) && typeof part['name'] === 'string' ? [part['name']] : [],
  );
}
