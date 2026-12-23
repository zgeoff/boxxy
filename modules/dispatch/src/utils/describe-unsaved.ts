import { describeThrown } from '@boxxy/engine';
import { P, match } from 'ts-pattern';

// Why the store can't save a value the deployment gave, or null for one it can. The store writes
// each value as JSON, which refuses a `BigInt` and an object that holds itself, and which would
// lose the other kinds below without an error.
export function describeUnsaved(value: unknown): string | null {
  try {
    JSON.stringify(value, refuseLost);

    return null;
  } catch (error) {
    return `the deployment gave a value that can't be saved: ${describeThrown(error)}`;
  }
}

function refuseLost(_key: string, value: unknown): unknown {
  const lost = match(value)
    .with(P.instanceOf(Map), () => 'Map')
    .with(P.instanceOf(Set), () => 'Set')
    .with(P.number, (number) => (Number.isFinite(number) ? null : String(number)))
    .otherwise(() => null);

  if (lost !== null) {
    throw new Error(`JSON holds no ${lost}`);
  }

  return value;
}
