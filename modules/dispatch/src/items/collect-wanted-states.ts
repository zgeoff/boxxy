import type { EvaluationVerdict, KeyReturns } from '@boxxy/engine';
import type { ReturnReason } from '@boxxy/model';
import type { Policy, PoolBackoff, StoredAttempt, StoredWantedRun } from '../types.ts';
import { collectFullLimits } from '../utils/collect-full-limits.ts';
import { compareWantedRuns } from '../utils/compare-wanted-runs.ts';

export interface WantedStatesInput {
  readonly item: string;
  readonly verdict: EvaluationVerdict;

  // every wanted run of every item, for the runs ahead of the item's own
  readonly runs: readonly StoredWantedRun[];

  // every open attempt of every item
  readonly attempts: readonly StoredAttempt[];

  // the seats held, by limit name
  readonly seatCounts: ReadonlyMap<string, number>;
  readonly policy: Policy;

  // each pool's back-off, by pool name; one that has ended stays in the store
  readonly backoffs: ReadonlyMap<string, PoolBackoff>;

  // ms since the epoch
  readonly now: number;

  // each of the item's keys with its attempts returned since its latest `retry` entry
  readonly returns: Readonly<Record<string, KeyReturns>>;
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

  // the reason of the key's newest return since its latest `retry` entry; null with no return
  readonly returned: ReturnReason | null;

  // the worker's words for that return; null when it gave none
  readonly returnedDetail: string | null;

  // ms since the epoch: while the pool of a run that waits is paused, when the pause ends at the
  // latest, since an attempt of the pool that settles ends it sooner; null otherwise
  readonly pausedUntil: number | null;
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
      returned: findLastReturn(input.returns, attempt.key)?.lastReason ?? null,
      returnedDetail: findLastReturn(input.returns, attempt.key)?.lastDetail ?? null,
      pausedUntil: null,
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
            returned: findLastReturn(input.returns, input.verdict.key)?.lastReason ?? null,
            returnedDetail: findLastReturn(input.returns, input.verdict.key)?.lastDetail ?? null,
            pausedUntil: null,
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

  const until = run.pool === null ? 0 : (input.backoffs.get(run.pool)?.until ?? 0);

  return {
    key: run.key,
    state: 'wanted',
    pool: run.pool,
    ahead,
    limits,
    returned: findLastReturn(input.returns, run.key)?.lastReason ?? null,
    returnedDetail: findLastReturn(input.returns, run.key)?.lastDetail ?? null,
    pausedUntil: until > input.now ? until : null,
  };
}

// A key is a name the flow chooses, so it may name an inherited property, such as `toString`.
function findLastReturn(
  returns: Readonly<Record<string, KeyReturns>>,
  key: string,
): KeyReturns | undefined {
  return Object.hasOwn(returns, key) ? returns[key] : undefined;
}
