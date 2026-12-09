import type { Deployment } from '../types.ts';

// A key the deployment's type lacks, such as `workers`, which come only from plug-ins, takes no
// value.
type DeploymentDeclaration<D extends Deployment> = D &
  Readonly<Record<Exclude<keyof D, keyof Deployment>, never>>;

export function defineDeployment<D extends Deployment>(deployment: DeploymentDeclaration<D>): D {
  return deployment;
}
