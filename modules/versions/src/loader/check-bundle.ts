import type { DeploymentManifest, Installed } from '@boxxy/engine';
import type { AnyFlow, Deployment, Fault } from '@boxxy/kit';
import { checkDeployment } from '@boxxy/kit';
import { collectBindings } from './collect-bindings.ts';
import { isDeployment } from './is-deployment.ts';
import { makeDeploymentLoader } from './make-deployment-loader.ts';

export type BundleCheck =
  | { readonly kind: 'load-failed'; readonly message: string }
  | {
      readonly kind: 'checked';

      // empty when the check passes
      readonly faults: readonly Fault[];
      readonly bindings: readonly Omit<DeploymentManifest['reporters'][number], 'settings'>[];
    };

// Loads the bundle once and checks it with no live version, as if a server install hosted each
// worker, function, process and reporter that the bundle's own plug-ins declare. The bindings come
// from the flows as declared, so a check that finds a fault still lists them.
export async function checkBundle(bundle: Uint8Array): Promise<BundleCheck> {
  const loaded = await makeDeploymentLoader(bundle)();

  if (!loaded.ok) {
    return { kind: 'load-failed', message: loaded.failure };
  }

  const deployment = loaded.value;

  if (!isDeployment(deployment)) {
    return { kind: 'load-failed', message: 'the default export is not a deployment' };
  }

  try {
    const checked = checkDeployment({
      deployment,
      live: null,
      ...collectDeclaredInstalled(deployment),
    });

    return {
      kind: 'checked',
      faults: checked.ok ? [] : checked.failure,
      bindings: collectBindings(collectFlows(deployment)).map((binding) => ({
        flow: binding.flow,
        report: binding.report,
        reporter: binding.reporter,
      })),
    };
  } catch (error) {
    return { kind: 'load-failed', message: Error.isError(error) ? error.message : String(error) };
  }
}

function collectDeclaredInstalled(deployment: Deployment): Installed {
  const plugins = deployment.plugins;

  return {
    workers: plugins.flatMap((plugin) => plugin.workers ?? []).map((part) => part.name),
    functions: plugins.flatMap((plugin) => plugin.functions ?? []).map((part) => part.name),
    processes: plugins.flatMap((plugin) => plugin.processes ?? []).map((part) => part.name),
    reporters: plugins.flatMap((plugin) => plugin.reporters ?? []).map((part) => part.name),
    events: plugins.flatMap((plugin) => plugin.events ?? []).map((part) => part.name),
  };
}

// The flows the check walks: each plug-in's, the deployment's own, and each item type's.
function collectFlows(deployment: Deployment): AnyFlow[] {
  const parts = [...deployment.plugins, deployment];
  const itemTypes = parts.flatMap((part) => part.itemTypes ?? []);

  const flows = [
    ...parts.flatMap((part) => part.flows ?? []),
    ...itemTypes.flatMap((itemType) => (itemType.flow === undefined ? [] : [itemType.flow])),
  ];

  return [...new Set(flows)];
}
