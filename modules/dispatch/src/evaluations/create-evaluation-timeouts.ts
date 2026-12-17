// Counts, for each item, the evaluations in a row that ran out of time. It lives in memory, so a
// restart starts every count again.
export interface EvaluationTimeouts {
  // the item's timed-out evaluations in a row; 0 for an item with none
  readonly read: (key: string) => number;

  // adds one timed-out evaluation of the item
  readonly record: (key: string) => void;

  // forgets the item's count
  readonly clear: (key: string) => void;

  // forgets the count of each item that is not among `keys`, so a closed item leaves no count
  readonly keepOnly: (keys: readonly string[]) => void;
}

export function createEvaluationTimeouts(): EvaluationTimeouts {
  const counts = new Map<string, number>();

  return {
    read: (key) => counts.get(key) ?? 0,
    record: (key) => {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    },
    clear: (key) => {
      counts.delete(key);
    },
    keepOnly: (keys) => {
      const kept = new Set(keys);

      for (const key of counts.keys()) {
        if (!kept.has(key)) {
          counts.delete(key);
        }
      }
    },
  };
}
