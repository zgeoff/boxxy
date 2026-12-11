import type { Fact, Usage } from '@boxxy/model';
import { collectValueDiff } from './collect-value-diff.ts';

interface RunResult {
  // the step input the flow passed the attempt, from its claim; null when the claim is not in the facts
  readonly input: unknown;
  readonly outcome: string;
  readonly usage: Usage;
  readonly minutes: number;
}

// mutable, as the contract's output types it
export interface TryComparison {
  readonly settled: (RunResult & { readonly key: string })[];
  readonly compared: {
    readonly key: string;
    readonly past: RunResult;
    readonly valueDiff: string[];
  }[];
}

// Each key the try item settled, with its newest settled attempt, in the order those attempts
// settled; and, for each of those keys the past item settled too, the past item's newest settled
// attempt under it, with the paths where the two values differ.
export function buildTryComparison(
  tryFacts: readonly Fact[],
  pastFacts: readonly Fact[],
): TryComparison {
  const tried = collectSettledRuns(tryFacts);
  const past = collectSettledRuns(pastFacts);

  return {
    settled: tried.map((run) => ({ key: run.key, ...run.result })),
    compared: tried.flatMap((run) => {
      const pastRun = past.find((candidate) => candidate.key === run.key);

      return pastRun === undefined
        ? []
        : [
            {
              key: run.key,
              past: pastRun.result,
              valueDiff: collectValueDiff(run.value, pastRun.value),
            },
          ];
    }),
  };
}

interface SettledRun {
  readonly key: string;
  readonly result: RunResult;
  readonly value: unknown;
}

// The newest settled attempt under each key, in the order those attempts settled. An attempt's
// minutes run from its start, or from its claim when it never started, to its settle.
function collectSettledRuns(facts: readonly Fact[]): SettledRun[] {
  const startedAtMs = new Map<string, number>();
  const inputs = new Map<string, unknown>();
  const newest = new Map<string, SettledRun>();

  for (const fact of facts) {
    if (fact.type === 'attempt.claimed') {
      inputs.set(fact.attempt.attemptId, fact.with.input);
    }

    if (fact.type === 'attempt.claimed' || fact.type === 'attempt.started') {
      startedAtMs.set(fact.attempt.attemptId, Date.parse(fact.at));
    }

    if (fact.type === 'attempt.settled') {
      const fromMs = startedAtMs.get(fact.attempt.attemptId) ?? Date.parse(fact.at);
      const key = fact.attempt.key;

      newest.delete(key);

      newest.set(key, {
        key,
        result: {
          input: inputs.get(fact.attempt.attemptId) ?? null,
          outcome: fact.how.kind === 'done' ? fact.how.outcome : fact.how.kind,
          usage: fact.usage,
          minutes: Math.round((Date.parse(fact.at) - fromMs) / 6000) / 10,
        },
        value: fact.value,
      });
    }
  }

  return [...newest.values()];
}
