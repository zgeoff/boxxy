import type { Fault } from './types.ts';

// The bundler knows a bundle's imports; it names each one that is a plug-in's `/server` entry or
// an adapter package.
export function buildServerImportFaults(modules: readonly string[]): readonly Fault[] {
  return modules.map((module) => ({ kind: 'imports-server-package', module }));
}
