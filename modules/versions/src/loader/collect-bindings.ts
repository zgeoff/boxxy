import type { DeploymentManifest } from '@boxxy/engine';
import type { AnyFlow } from '@boxxy/kit';

// Every report binding of the flows, then every fact binding, each with its reporter and settings.
export function collectBindings(flows: readonly AnyFlow[]): DeploymentManifest['reporters'] {
  return [
    ...flows.flatMap((flow) =>
      Object.entries(flow.reporters ?? {}).map(([report, binding]) => ({
        flow: flow.name,
        report,
        reporter: binding.via.name,
        settings: binding.settings,
      })),
    ),
    ...flows.flatMap((flow) =>
      Object.entries(flow.facts ?? {}).flatMap(([factType, bindings]) =>
        (bindings ?? []).map((binding) => ({
          flow: flow.name,
          report: factType,
          reporter: binding.via.name,
          settings: binding.settings,
        })),
      ),
    ),
  ];
}
