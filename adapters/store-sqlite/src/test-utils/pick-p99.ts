// The nearest-rank p99 of the samples, which is the largest one when fewer than 100 are given, or 0
// when none are.
export function pickP99(samples: readonly number[]): number {
  const sorted = samples.toSorted((left, right) => left - right);

  return sorted[Math.ceil(sorted.length * 0.99) - 1] ?? 0;
}
