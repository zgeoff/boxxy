import type { AnyRecipe, Run, StartOptions } from '@boxxy/kit';
import type { AttemptEntry } from './collect-key-records.ts';
import { collectKeyRecords } from './collect-key-records.ts';
import { formatIssues } from './format-issues.ts';
import { pickVerdict } from './pick-verdict.ts';
import type {
  EvaluateInput,
  Evaluation,
  FlowFault,
  GoingEffect,
  Intent,
  StartIntent,
} from './types.ts';

export type FlowOutcome =
  | { readonly kind: 'pending' }
  | { readonly kind: 'returned'; readonly returned: unknown }
  | { readonly kind: 'threw'; readonly message: string };

interface StepHandle {
  readonly start: (key: string, input: unknown, options?: StartOptions) => Run<unknown>;
}

interface Replay {
  // by handle name
  readonly steps: Readonly<Record<string, StepHandle>>;
  readonly tools: object;
  readonly collectEvaluation: (outcome: FlowOutcome) => Evaluation;
}

type RunState = ReturnType<Run<unknown>['state']>;

// The handles and tools one evaluation hands the flow, and what the flow asked for through them.
export function buildReplay(input: EvaluateInput): Replay {
  const records = collectKeyRecords(input.history);

  const goingEffects = new Map(
    input.going.map((going) => [going.key, toEffectLabel(going.effect)]),
  );

  // a map, so a key such as `constructor` never reads a prototype's value
  const returnedCounts = new Map(Object.entries(input.returned));
  const effects = new Map<string, string>();
  const handles = new Map<string, Run<unknown>>();

  const starts: StartIntent[] = [];
  const others: Intent[] = [];

  const cancelled = new Set<string>();
  const reads = new Set<string>();

  // the hold reason of each used-up key: its attempts or its returns
  const usedUpReasons = new Map<string, string>();

  const faults: FlowFault[] = [];
  const counts = { pendingHandles: 0 };

  const buildPendingRun = (
    key: string,
    state: () => RunState,
    cancel: () => void,
  ): Run<unknown> => {
    counts.pendingHandles += 1;

    return Object.assign(new Promise<unknown>(() => {}), { key, get: findNoResult, state, cancel });
  };

  // the effect a key already names in the history, in `going`, or earlier in this evaluation
  const findBoundEffect = (key: string): string | undefined =>
    records.get(key)?.effect ?? goingEffects.get(key) ?? effects.get(key);

  const startRun = (
    recipe: AnyRecipe,
    key: string,
    rawInput: unknown,
    options: StartOptions | undefined,
  ): Run<unknown> => {
    const asked = `step ${recipe.step.name}`;
    const existing = handles.get(key);

    if (existing !== undefined && effects.get(key) === asked) {
      return existing;
    }

    reads.add(key);

    const record = records.get(key);
    const held = findHeldEffect(asked, [record?.effect, goingEffects.get(key), effects.get(key)]);

    if (held !== undefined) {
      faults.push({ kind: 'key-reused', key, held, asked });

      return buildPendingRun(
        key,
        () => 'none',
        () => {},
      );
    }

    const continues = options?.continues ?? null;

    // read before this start binds its own key, so a run can't continue itself
    const continuedEffect = continues === null ? undefined : findBoundEffect(continues);

    effects.set(key, asked);

    const attempts = record?.attempts ?? [];
    const kept = findKept(attempts, recipe);
    const spent = countSpent(attempts, recipe);

    const runState = pickRunState({
      kept: kept !== null,
      cancelled: record?.cancelled ?? false,
      going: goingEffects.has(key),
      spent,
      attempts: recipe.attempts,
      returned: returnedCounts.get(key) ?? 0,
      returnedMax: recipe.returnedMax,
    });

    // A kept result stands whatever input the flow computes now, so only a run that can still
    // start checks its input.
    if (runState === 'none' || runState === 'going' || runState === 'used-up') {
      const parsed = recipe.step.input.safeParse(rawInput);

      if (parsed.success) {
        faults.push(
          ...collectContinuesFaults({
            key,
            continues,
            recipe,
            boundEffect: continuedEffect,
          }),
        );
      } else {
        faults.push({
          kind: 'input-refused',
          key,
          step: recipe.step.name,
          issues: formatIssues('input', parsed.error.issues),
        });
      }

      if (runState === 'used-up') {
        const reason = spent >= recipe.attempts ? 'attempts used up' : 'returns used up';

        usedUpReasons.set(key, reason);
      }

      starts.push({
        kind: 'start',
        key,
        step: recipe.step.name,
        recipe: recipe.name,
        state: runState === 'none' ? 'wanted' : runState,
        input: parsed.data,
        continues,
        fields: options?.fields ?? {},
      });
    }

    const state = (): RunState => runState;

    const cancel = (): void => {
      if (runState === 'done' || runState === 'cancelled' || cancelled.has(key)) {
        return;
      }

      cancelled.add(key);
      others.push({ kind: 'cancel', key });
    };

    const run =
      kept === null
        ? buildPendingRun(key, state, cancel)
        : buildKeptRun(structuredClone(kept.result), {
            key,
            state,
            cancel,
            landedAt: kept.sequence,
          });

    handles.set(key, run);

    return run;
  };

  // One handle per declared step, under its own name: `fromEntries` defines each name as an own
  // property, where assignment would treat `__proto__` as the prototype.
  const steps: Readonly<Record<string, StepHandle>> = Object.fromEntries(
    Object.keys(input.flow.steps).flatMap((handleName) => {
      const recipe = Object.hasOwn(input.flow.recipes, handleName)
        ? input.flow.recipes[handleName]
        : undefined;

      if (recipe === undefined) {
        return [];
      }

      const handle: StepHandle = {
        start: (key, rawInput, options) => startRun(recipe, key, rawInput, options),
      };

      return [[handleName, handle]];
    }),
  );

  const reports = Object.fromEntries(
    Object.keys(input.flow.reports ?? {}).map((report) => [report, { send: throwUnserved }]),
  );

  const collectEvaluation = (outcome: FlowOutcome): Evaluation => {
    const allFaults = [...faults, ...collectOutcomeFaults(outcome, counts.pendingHandles)];

    if (allFaults.length > 0) {
      return {
        intents: [],
        verdict: { kind: 'hold', reason: 'flow fault', key: null },
        reads: [...reads],
        awaits: [],
        faults: allFaults,
      };
    }

    const returned = outcome.kind === 'returned' ? outcome.returned : undefined;

    return {
      intents: [...starts, ...others],
      verdict: pickVerdict(returned, starts, usedUpReasons),
      reads: [...reads],
      awaits: [],
      faults: [],
    };
  };

  return {
    steps,
    tools: { items: { file: throwUnserved }, reports, messages: { next: throwUnserved } },
    collectEvaluation,
  };
}

function toEffectLabel(effect: GoingEffect): string {
  return effect.kind === 'step' ? `step ${effect.step}` : 'filing';
}

function findNoResult(): undefined {
  return undefined;
}

// the first effect that already holds the key and differs from the one asked for
function findHeldEffect(
  asked: string,
  holders: readonly (string | null | undefined)[],
): string | undefined {
  return (
    holders.find((holder) => holder !== undefined && holder !== null && holder !== asked) ??
    undefined
  );
}

interface Kept {
  readonly result: { readonly outcome: string; readonly value: unknown };
  readonly sequence: number;
}

// The newest `done` entry since the key's latest retry whose outcome is not in the recipe's `again`.
function findKept(attempts: readonly AttemptEntry[], recipe: AnyRecipe): Kept | null {
  const kept = attempts.findLast((attempt) => isKept(attempt, recipe));

  if (kept === undefined || kept.settled.kind !== 'done') {
    return null;
  }

  return { result: { outcome: kept.settled.outcome, value: kept.value }, sequence: kept.sequence };
}

function isKept(attempt: AttemptEntry, recipe: AnyRecipe): boolean {
  return attempt.settled.kind === 'done' && !(recipe.again ?? []).includes(attempt.settled.outcome);
}

function countSpent(attempts: readonly AttemptEntry[], recipe: AnyRecipe): number {
  return attempts.filter((attempt) => !isKept(attempt, recipe)).length;
}

interface RunFacts {
  readonly kept: boolean;
  readonly cancelled: boolean;
  readonly going: boolean;

  // attempts since the latest retry that settled with no kept result
  readonly spent: number;

  // the recipe's budget of attempts
  readonly attempts: number;

  // returned attempts since the latest retry
  readonly returned: number;

  // the recipe's budget of returns
  readonly returnedMax: number | undefined;
}

function pickRunState(run: RunFacts): RunState {
  if (run.kept) {
    return 'done';
  }

  if (run.cancelled) {
    return 'cancelled';
  }

  if (run.going) {
    return 'going';
  }

  const returnsUsedUp = run.returnedMax !== undefined && run.returned >= run.returnedMax;

  return run.spent >= run.attempts || returnsUsedUp ? 'used-up' : 'none';
}

interface ContinuesCheck {
  readonly key: string;
  readonly continues: string | null;
  readonly recipe: AnyRecipe;

  // the effect the continued key names, if any
  readonly boundEffect: string | null | undefined;
}

// A `continues` names an earlier run of the same step, on a worker that can continue a session.
function collectContinuesFaults(check: ContinuesCheck): FlowFault[] {
  if (check.continues === null) {
    return [];
  }

  if (check.recipe.worker.can?.continue !== true) {
    return [{ kind: 'cannot-continue', key: check.key, recipe: check.recipe.name }];
  }

  if (check.boundEffect !== `step ${check.recipe.step.name}`) {
    return [{ kind: 'continues-unknown', key: check.key, continues: check.continues }];
  }

  return [];
}

// The engine sets this registered key on each handle that holds a result, to the history sequence
// of the entry that gave it. The kit's `first` reads it to pick the result that landed first.
const LANDED_AT = Symbol.for('boxxy.run.landed-at');

interface KeptRunParts {
  readonly key: string;
  readonly state: () => RunState;
  readonly cancel: () => void;
  readonly landedAt: number;
}

// A handle that resolves with its own copy of the kept result, so a flow that changes the value
// changes nothing in the history the next replay reads.
function buildKeptRun(result: Kept['result'], parts: KeptRunParts): Run<unknown> {
  return Object.assign(Promise.resolve<unknown>(result), {
    key: parts.key,
    get: () => result,
    state: parts.state,
    cancel: parts.cancel,
    [LANDED_AT]: parts.landedAt,
  });
}

// A flow that calls a tool this engine doesn't serve faults with `threw`.
function throwUnserved(): never {
  throw new Error('the engine does not serve filings, reports or messages');
}

// A flow still pending after the drain, with no handle pending, awaits a promise the engine
// doesn't own.
function collectOutcomeFaults(outcome: FlowOutcome, pendingHandles: number): FlowFault[] {
  if (outcome.kind === 'threw') {
    return [{ kind: 'threw', message: outcome.message }];
  }

  if (outcome.kind === 'pending' && pendingHandles === 0) {
    return [{ kind: 'foreign-await' }];
  }

  return [];
}
