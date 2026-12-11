import type { StoredWantedRun } from '../types.ts';
import { compareSortKeys } from './compare-sort-keys.ts';

// The claim's order within a pool: ascending sort key, then oldest wanted first, then by item and
// key, so two claims over the same rows pick the same run.
export function compareWantedRuns(left: StoredWantedRun, right: StoredWantedRun): number {
  return (
    compareSortKeys(left.sortKey ?? [], right.sortKey ?? []) ||
    left.wantedAt - right.wantedAt ||
    compareText(left.item, right.item) ||
    compareText(left.key, right.key)
  );
}

function compareText(left: string, right: string): number {
  if (left === right) {
    return 0;
  }

  return left < right ? -1 : 1;
}
