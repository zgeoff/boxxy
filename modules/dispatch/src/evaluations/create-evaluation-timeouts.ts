// Counts, for each item, the evaluations in a row that ran out of time. It lives in memory, so a
// restart starts every count again.
export interface EvaluationTimeouts {
  // adds one timed-out evaluation of the item, and answers how many it has had in a row
  readonly record: (key: string) => number;

  // forgets the item's count
  readonly clear: (key: string) => void;

  // forgets the count of each item that is not among `keys`, so a closed item leaves no count
  readonly keepOnly: (keys: readonly string[]) => void;
}

export function createEvaluationTimeouts(): EvaluationTimeouts {
  const counts = new Map<string, number>();

  return {
    record: (key) => {
      const count = (counts.get(key) ?? 0) + 1;

      counts.set(key, count);

      return count;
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
