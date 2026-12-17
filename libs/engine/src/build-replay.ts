import type { AnyRecipe, Filing, Run, StartOptions } from '@boxxy/kit';
import type { HistoryEntry } from '@boxxy/model';
import type { z } from 'zod';
import type { AttemptEntry } from './collect-key-records.ts';
import { collectKeyRecords } from './collect-key-records.ts';
import { describeThrown } from './describe-thrown.ts';
import { formatIssues } from './format-issues.ts';
import { findRetryKey, pickVerdict } from './pick-verdict.ts';
import type {
  EvaluateInput,
  Evaluation,
  FlowFault,
  GoingEffect,
  Intent,
  KeyReturns,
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
  readonly reportParses: readonly Promise<void>[];
}

type RunState = ReturnType<Run<unknown>['state']>;

interface ReceivedMessage {
  readonly value: unknown;

  // the caller who sent the message
  readonly by: string;
}

// The handles and tools one evaluation hands the flow, and what the flow asked for through them.
export function buildReplay(input: EvaluateInput): Replay {
  const records = collectKeyRecords(input.history);

  const goingEffects = new Map(
    input.going.map((going) => [going.key, toEffectLabel(going.effect)]),
  );

  // a map, so a key such as `constructor` never reads a prototype's value
  const returns = new Map(Object.entries(input.returned));
  const effects = new Map<string, string>();
  const handles = new Map<string, Run<unknown>>();

  const starts: StartIntent[] = [];

  // null holds the place of a report whose parse has not settled
  const others: (Intent | null)[] = [];

  const cancelled = new Set<string>();
  const reads = new Set<string>();

  // the hold reason of each used-up key: its attempts, or its returns with the newest return's reason
  const usedUpReasons = new Map<string, string>();

  // the keys a hold may name to retry: a key the retry call accepts, whose run holds a kept result
  // and has no attempt going
  const keptKeys = new Set<string>();

  const faults: (FlowFault | null)[] = [];
  const reportParses: Promise<void>[] = [];
  const counts = { pendingHandles: 0, openFilings: 0 };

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

    // a going attempt would land after the retry and take its place
    if (kept !== null && key !== '' && !goingEffects.has(key)) {
      keptKeys.add(key);
    }

    const runState = pickRunState({
      kept: kept !== null,
      cancelled: record?.cancelled ?? false,
      going: goingEffects.has(key),
      spent,
      attempts: recipe.attempts,
      returned: returns.get(key)?.count ?? 0,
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
        usedUpReasons.set(key, toUsedUpReason(spent >= recipe.attempts, returns.get(key)));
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

  // A filing binds its key to `filing` and asks for the item on every evaluation until the history
  // holds the item's end, since the refresh loop stores each evaluation's filings whole.
  const fileItem = (
    type: string,
    key: string,
    filing: Omit<Filing, 'key' | 'type'>,
  ): Run<unknown> => {
    const asked = 'filing';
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

    effects.set(key, asked);

    const ended = record?.ended ?? null;

    if (ended !== null) {
      const run = buildKeptRun(structuredClone({ reason: ended.reason, value: ended.value }), {
        key,
        state: () => 'done',
        cancel: () => {},
        landedAt: ended.sequence,
      });

      handles.set(key, run);

      return run;
    }

    counts.openFilings += 1;

    others.push({ kind: 'file', key, filing: { ...filing, key, type } });

    const run = buildPendingRun(
      key,
      () => 'going',
      () => {},
    );

    handles.set(key, run);

    return run;
  };

  const sendReport = (report: string, schema: z.ZodObject, key: string, value: unknown): void => {
    const asked = `report ${report}`;

    if (effects.get(key) === asked) {
      return;
    }

    reads.add(key);

    const record = records.get(key);
    const held = findHeldEffect(asked, [record?.effect, goingEffects.get(key), effects.get(key)]);

    if (held !== undefined) {
      faults.push({ kind: 'key-reused', key, held, asked });

      return;
    }

    effects.set(key, asked);

    if (record?.effect === asked) {
      return;
    }

    // A copy, so a flow that changes the value after the send changes nothing the schema checked.
    const copy: unknown = structuredClone(value);
    const intentAt = others.push(null) - 1;
    const faultAt = faults.push(null) - 1;

    reportParses.push(
      (async () => {
        try {
          const parsed = await schema.safeParseAsync(copy);

          if (parsed.success) {
            others[intentAt] = { kind: 'report', key, report, value: parsed.data };
          } else {
            faults[faultAt] = {
              kind: 'report-refused',
              key,
              report,
              issues: formatIssues('value', parsed.error.issues),
            };
          }
        } catch (error) {
          faults[faultAt] = { kind: 'threw', message: describeThrown(error) };
        }
      })(),
    );
  };

  const reports = Object.fromEntries(
    Object.entries(input.flow.reports ?? {}).map(([report, schema]) => [
      report,
      {
        send: (key: string, value: unknown) => {
          sendReport(report, schema, key, value);
        },
      },
    ]),
  );

  const messages = collectMessages(input.history);

  const messageCalls = new Map<string, number>();
  const awaits = new Set<string>();

  const resolveNextMessage = (name: string): Promise<ReceivedMessage> => {
    const index = messageCalls.get(name) ?? 0;

    messageCalls.set(name, index + 1);

    const message = messages.get(name)?.at(index);

    if (message === undefined) {
      awaits.add(name);

      return new Promise<ReceivedMessage>(() => {});
    }

    return Promise.resolve(structuredClone({ value: message.value, by: message.by }));
  };

  const collectEvaluation = (outcome: FlowOutcome): Evaluation => {
    const allFaults = [
      ...faults.filter((fault) => fault !== null),
      ...collectOutcomeFaults(outcome, counts.pendingHandles + awaits.size),
      ...collectRetryFaults(outcome, keptKeys),
    ];

    if (allFaults.length > 0) {
      return {
        intents: [],
        verdict: { kind: 'hold', reason: 'flow fault', key: null },
        reads: [...reads],
        awaits: [...awaits],
        faults: allFaults,
      };
    }

    const returned = outcome.kind === 'returned' ? outcome.returned : undefined;

    return {
      intents: [...starts, ...others.filter((intent) => intent !== null)],
      verdict: pickVerdict(
        returned,
        { starts, othersOpen: counts.openFilings > 0 || awaits.size > 0 },
        usedUpReasons,
      ),
      reads: [...reads],
      awaits: [...awaits],
      faults: [],
    };
  };

  return {
    steps,
    tools: { items: { file: fileItem }, reports, messages: { next: resolveNextMessage } },
    collectEvaluation,
    reportParses,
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

// A key whose returns ran out names the reason of its newest return, so the owner sees what to fix
// before a retry.
function toUsedUpReason(isAttemptsSpent: boolean, keyReturns: KeyReturns | undefined): string {
  if (isAttemptsSpent) {
    return 'attempts used up';
  }

  return keyReturns === undefined ? 'returns used up' : `returns used up: ${keyReturns.lastReason}`;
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

// A handle that resolves with its own copy of the kept result, or of a filed item's end, so a flow
// that changes the value changes nothing in the history the next replay reads.
function buildKeptRun(result: unknown, parts: KeptRunParts): Run<unknown> {
  return Object.assign(Promise.resolve<unknown>(result), {
    key: parts.key,
    get: () => result,
    state: parts.state,
    cancel: parts.cancel,
    [LANDED_AT]: parts.landedAt,
  });
}

type MessageEntry = Extract<HistoryEntry, { readonly kind: 'message' }>;

function collectMessages(
  history: readonly HistoryEntry[],
): ReadonlyMap<string, readonly MessageEntry[]> {
  const messages = new Map<string, MessageEntry[]>();

  for (const entry of history) {
    if (entry.kind === 'message') {
      messages.set(entry.name, [...(messages.get(entry.name) ?? []), entry]);
    }
  }

  return messages;
}

// A flow still pending after the drain, with no handle or message pending, awaits a promise the
// engine doesn't own.
function collectOutcomeFaults(outcome: FlowOutcome, pendingHandles: number): FlowFault[] {
  if (outcome.kind === 'threw') {
    return [{ kind: 'threw', message: outcome.message }];
  }

  if (outcome.kind === 'pending' && pendingHandles === 0) {
    return [{ kind: 'foreign-await' }];
  }

  return [];
}

// A retry sets aside a kept result, so a hold that names a key with none, such as a typo or a run
// still going, would offer a retry that changes nothing.
function collectRetryFaults(outcome: FlowOutcome, keptKeys: ReadonlySet<string>): FlowFault[] {
  const key = outcome.kind === 'returned' ? findRetryKey(outcome.returned) : undefined;

  return key === undefined || keptKeys.has(key) ? [] : [{ kind: 'retry-without-result', key }];
}
