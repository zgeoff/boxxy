import type { EvaluationVerdict, KeyReturns } from '@boxxy/engine';
import type { Policy, StoredAttempt, StoredWantedRun } from '../types.ts';
import { collectFullLimits } from '../utils/collect-full-limits.ts';
import { compareWantedRuns } from '../utils/compare-wanted-runs.ts';

export interface WantedStatesInput {
  readonly item: string;
  readonly verdict: EvaluationVerdict;

  // every wanted run of every item, for the runs ahead of the item's own
  readonly runs: readonly StoredWantedRun[];

  // every open attempt of every item
  readonly attempts: readonly StoredAttempt[];

  // the item's attempts returned since each key's latest retry, by key
  readonly returns: Readonly<Record<string, KeyReturns>>;

  // the seats held, by limit name
  readonly seatCounts: ReadonlyMap<string, number>;
  readonly policy: Policy;
}

// `ahead` and `limits` describe a run that waits: the fresh runs its pool's claim takes before it,
// and each full limit that counts it
export interface WantedState {
  readonly key: string;
  readonly state: 'wanted' | 'going' | 'used-up';
  readonly pool: string | null;
  readonly ahead: number | null;
  readonly limits: readonly {
    readonly name: string;
    readonly max: number;
    readonly held: number;
  }[];

  // the reason of the key's last return since its latest retry; null when it has none
  readonly returned: string | null;
}

// The item's runs as the store holds them: each wanted run, each key with an attempt open, and the
// used-up key its stored verdict holds on.
export function collectWantedStates(input: WantedStatesInput): WantedState[] {
  const wanted = input.runs
    .filter((run) => run.item === input.item)
    .map((run): WantedState => buildWaiting(input, run));

  const going = input.attempts
    .filter((attempt) => attempt.item === input.item)
    .map((attempt): WantedState => ({
      key: attempt.key,
      state: 'going',
      pool: attempt.pool,
      ahead: null,
      limits: [],
      returned: findLastReturn(input, attempt.key),
    }));

  const usedUp: WantedState[] =
    input.verdict.kind === 'hold' && input.verdict.key !== null
      ? [
          {
            key: input.verdict.key,
            state: 'used-up',
            pool: null,
            ahead: null,
            limits: [],
            returned: findLastReturn(input, input.verdict.key),
          },
        ]
      : [];

  return [...wanted, ...going, ...usedUp];
}

function buildWaiting(input: WantedStatesInput, run: StoredWantedRun): WantedState {
  const ahead =
    run.pool === null
      ? null
      : input.runs.filter(
          (other) =>
            other !== run &&
            !other.stale &&
            other.pool === run.pool &&
            compareWantedRuns(other, run) < 0 &&
            collectFullLimits(input.policy.limits, input.seatCounts, other.fields).length === 0,
        ).length;

  const limits = collectFullLimits(input.policy.limits, input.seatCounts, run.fields).map(
    (limit) => ({
      name: limit.name,
      max: limit.max,
      held: input.seatCounts.get(limit.name) ?? 0,
    }),
  );

  return {
    key: run.key,
    state: 'wanted',
    pool: run.pool,
    ahead,
    limits,
    returned: findLastReturn(input, run.key),
  };
}

// A key is a name the flow chooses, so it may name an inherited property, such as `toString`.
function findLastReturn(input: WantedStatesInput, key: string): string | null {
  return Object.hasOwn(input.returns, key) ? (input.returns[key]?.reason ?? null) : null;
}
