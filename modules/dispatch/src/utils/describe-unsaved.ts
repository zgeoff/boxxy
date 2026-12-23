import { describeThrown } from '@boxxy/engine';

// Why the store can't save a value the deployment gave, or null for one it can. The store writes
// each value as JSON, which holds no `BigInt` and no object that holds itself.
export function describeUnsaved(value: unknown): string | null {
  try {
    JSON.stringify(value);

    return null;
  } catch (error) {
    return `the deployment gave a value that can't be saved: ${describeThrown(error)}`;
  }
}
