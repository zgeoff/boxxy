import type { DeploymentManifest } from '@boxxy/engine';

// The settings the manifest keeps for the plug-in, or null when the deployment sets none.
export function pickPluginSettings(
  settings: DeploymentManifest['pluginSettings'],
  plugin: string,
): unknown {
  return Object.hasOwn(settings, plugin) ? (settings[plugin] ?? null) : null;
}
