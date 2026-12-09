import type { Run } from '../types.ts';

// resolves with the member whose result landed first in the item's history
export function first<Result>(
  runs: readonly Run<Result>[],
): Promise<{ readonly index: number; readonly result: Result }> {
  const [winner] = runs
    .map((run, index) => findLanded(run, index))
    .filter((member) => member !== null)
    .toSorted((left, right) => left.landedAt - right.landedAt);

  if (winner === undefined) {
    // pending for the rest of the evaluation, like the runs it waits on
    return new Promise(() => {});
  }

  return Promise.resolve({ index: winner.index, result: winner.result });
}

// The engine sets this key on each handle that holds a result, to the history sequence of the entry
// that gave it. The symbol is registered, so the engine names it without importing this file.
const LANDED_AT = Symbol.for('boxxy.run.landed-at');

interface Landed<Result> {
  readonly index: number;
  readonly result: Result;
  readonly landedAt: number;
}

function findLanded<Result>(run: Run<Result>, index: number): Landed<Result> | null {
  const landedAt: unknown = Reflect.get(run, LANDED_AT);
  const result = run.get();

  if (typeof landedAt !== 'number' || result === undefined) {
    return null;
  }

  return { index, result, landedAt };
}
