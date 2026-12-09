import type { Deployment } from '../types.ts';

export function defineDeployment<D extends Deployment>(deployment: D): D {
  return deployment;
}
