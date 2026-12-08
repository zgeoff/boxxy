import type {
  EvaluateInput,
  Evaluation,
  EvaluationVerdict,
  FlowFault,
  FlowTools,
  HistoryEntry,
  Intent,
  ItemEnd,
  Run,
  StepHandle,
  StepResult,
  Verdict,
} from './types.ts';

export function hold(reason: string): Verdict {
  return { kind: 'hold', reason };
}

export function end(reason: string, value?: unknown): Verdict {
  return value === undefined ? { kind: 'end', reason } : { kind: 'end', reason, value };
}

// A promise the engine owns. Native `await` on a plain Promise never calls its `then`, so the
// engine could not tell an awaited handle from an ignored one. A subclass makes `await` go through
// `then`, which marks the promise as awaited. Derived promises are plain ones.
class OwnedPromise<T> extends Promise<T> {
  static override get [Symbol.species](): PromiseConstructor {
    return Promise;
  }

  subscribed = false;

  override then<A = T, B = never>(
    onFulfilled?: ((value: T) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): Promise<A | B> {
    this.subscribed = true;
    return super.then(onFulfilled, onRejected);
  }
}

type Lookup<T> =
  | { readonly has: true; readonly value: T; readonly sequence: number }
  | { readonly has: false };

type RunState = 'none' | 'going' | 'done' | 'used-up' | 'cancelled';

type KeyIndex = {
  done: Extract<HistoryEntry, { kind: 'attempt' }> | null;
  failures: number;
  cancelled: boolean;
  ended: Extract<HistoryEntry, { kind: 'filed-item-ended' }> | null;
  reported: boolean;
  input: { readonly value: unknown } | null; // the input of the newest attempt
  effect: string | null; // what the history binds the key to
};

export async function evaluate(input: EvaluateInput): Promise<Evaluation> {
  const close = input.history.find((entry) => entry.kind === 'close');
  if (close !== undefined) {
    return {
      intents: [],
      verdict: { kind: 'end', reason: close.reason },
      reads: [],
      awaits: [],
      faults: [],
    };
  }

  const index = indexHistory(input.history);
  const messagesByName = collectMessages(input.history);
  const going = new Set(input.going);

  const intents: Intent[] = [];
  const reads = new Set<string>();
  const awaits = new Set<string>();
  const faults: FlowFault[] = [];
  const effects = new Map<string, string>();
  const handles = new Map<string, Run<unknown>>();
  const pending: { promise: Promise<unknown>; canSettle: boolean }[] = [];
  const plain = input.awaitCheck === 'any-pending';
  const nextCount = new Map<string, number>();
  let open = true;

  function readKey(key: string): KeyIndex {
    reads.add(key);
    return index.get(key) ?? emptyKeyIndex();
  }

  function bindEffect(key: string, asked: string, held: string | null): boolean {
    const bound = held ?? effects.get(key) ?? null;
    if (bound !== null && bound !== asked) {
      faults.push({ kind: 'key-reused', key, held: bound, asked });
      return false;
    }
    effects.set(key, asked);
    return true;
  }

  // with `any-pending`, every handle is a plain promise, which the repo's lint accepts
  function own<T>(lookup: Lookup<T>, canSettle: boolean): Promise<T> {
    const Made = plain ? Promise : OwnedPromise;
    if (lookup.has) {
      return new Made<T>((resolve) => resolve(lookup.value));
    }
    const promise = new Made<T>(() => {});
    // a promise made after the evaluation closed stays pending and counts for nothing
    if (open) {
      pending.push({ promise, canSettle });
    }
    return promise;
  }

  function toRun<T>(
    key: string,
    promise: Promise<T>,
    lookup: Lookup<T>,
    state: Run<T>['state'],
    cancel: () => void,
  ): Run<T> {
    return Object.assign(promise, {
      key,
      get: () => (lookup.has ? lookup.value : undefined),
      state,
      cancel,
    });
  }

  function startStep(step: string, key: string, stepInput: unknown): Run<StepResult> {
    const existing = handles.get(key);
    if (open && existing !== undefined && effects.get(key) === `step ${step}`) {
      return toStepRun(existing);
    }
    const entry = readKey(key);
    const lookup: Lookup<StepResult> =
      entry.done === null
        ? { has: false }
        : {
            has: true,
            value: { outcome: entry.done.outcome ?? '', value: entry.done.value },
            sequence: entry.done.sequence,
          };
    const state = pickRunState(entry, going.has(key), input.attempts);
    const bound = open && bindEffect(key, `step ${step}`, entry.effect);

    if (
      bound &&
      input.inputCheck === 'strict' &&
      entry.input !== null &&
      JSON.stringify(entry.input.value) !== JSON.stringify(stepInput)
    ) {
      faults.push({ kind: 'input-changed', key });
    }
    if (bound && state !== 'done' && state !== 'cancelled') {
      intents.push({
        kind: 'start',
        key,
        step,
        state: state === 'none' ? 'wanted' : state,
        input: stepInput,
      });
    }

    const canSettle = bound && (state === 'none' || state === 'going');
    const promise = own(bound ? lookup : { has: false }, canSettle);
    const run = toRun(
      key,
      promise,
      lookup,
      () => state,
      () => {
        if (open && entry.done === null && !entry.cancelled) {
          intents.push({ kind: 'cancel', key });
        }
      },
    );
    if (bound) {
      handles.set(key, run);
    }
    return run;
  }

  function fileItem(type: string, key: string, filing: unknown): Run<ItemEnd> {
    const entry = readKey(key);
    const lookup: Lookup<ItemEnd> =
      entry.ended === null
        ? { has: false }
        : {
            has: true,
            value: { reason: entry.ended.reason, value: entry.ended.value },
            sequence: entry.ended.sequence,
          };
    const bound = open && bindEffect(key, 'filing', entry.effect);
    if (bound && entry.ended === null) {
      intents.push({ kind: 'file', key, type, filing });
    }
    const promise = own(bound ? lookup : { has: false }, bound);
    return toRun(
      key,
      promise,
      lookup,
      () => (lookup.has ? 'done' : 'going'),
      () => {},
    );
  }

  function nextMessage(name: string): Promise<unknown> {
    const count = nextCount.get(name) ?? 0;
    nextCount.set(name, count + 1);
    const message = messagesByName.get(name)?.[count];
    if (message === undefined && open) {
      awaits.add(name);
    }
    return own(
      message === undefined
        ? { has: false }
        : { has: true, value: message.value, sequence: message.sequence },
      true,
    );
  }

  function sendReport(report: string, key: string, value: unknown): void {
    const entry = readKey(key);
    if (open && bindEffect(key, `report ${report}`, entry.effect) && !entry.reported) {
      intents.push({ kind: 'report', key, report, value });
    }
  }

  function first<Result>(
    runs: readonly Run<Result>[],
  ): Promise<{ readonly index: number; readonly result: Result }> {
    const landed = runs
      .map((run, position) => ({ position, run, sequence: pickResultSequence(index.get(run.key)) }))
      .filter((member) => member.sequence !== null && member.run.get() !== undefined)
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))[0];
    if (landed === undefined) {
      return own(
        { has: false },
        runs.some((run) => run.state() === 'none' || run.state() === 'going'),
      );
    }
    const result = landed.run.get();
    return own(
      result === undefined
        ? { has: false }
        : { has: true, value: { index: landed.position, result }, sequence: 0 },
      false,
    );
  }

  const steps: Record<string, StepHandle> = {};
  for (const step of input.flow.steps) {
    steps[step] = { start: (key, stepInput) => startStep(step, key, stepInput) };
  }
  const reports: Record<string, { send(key: string, value: unknown): void }> = {};
  for (const report of input.flow.reports ?? []) {
    reports[report] = { send: (key, value) => sendReport(report, key, value) };
  }
  const tools: FlowTools = {
    items: { file: fileItem },
    messages: { next: nextMessage },
    reports,
    first,
  };

  let settled:
    | { kind: 'pending' }
    | { kind: 'returned'; value: Verdict | void }
    | { kind: 'threw'; message: string } = {
    kind: 'pending',
  };
  void (async () => input.flow.run(input.item, steps, tools))().then(
    (value) => {
      settled = { kind: 'returned', value };
    },
    (error: unknown) => {
      settled = { kind: 'threw', message: error instanceof Error ? error.message : String(error) };
    },
  );
  await input.drain();
  open = false;

  return composeEvaluation({
    settled,
    intents,
    reads,
    awaits,
    faults,
    pending,
    awaitCheck: input.awaitCheck ?? 'subscribed',
  });

  function toStepRun(run: Run<unknown>): Run<StepResult> {
    // the map holds only step runs under a `step` effect
    return run as Run<StepResult>;
  }
}

function composeEvaluation(state: {
  settled:
    | { kind: 'pending' }
    | { kind: 'returned'; value: Verdict | void }
    | { kind: 'threw'; message: string };
  intents: Intent[];
  reads: Set<string>;
  awaits: Set<string>;
  faults: FlowFault[];
  pending: { promise: Promise<unknown>; canSettle: boolean }[];
  awaitCheck: 'subscribed' | 'any-pending';
}): Evaluation {
  const faults = [...state.faults];
  if (state.settled.kind === 'threw') {
    faults.push({ kind: 'threw', message: state.settled.message });
  }
  if (
    state.settled.kind === 'pending' &&
    faults.length === 0 &&
    !state.pending.some(
      (entry) =>
        state.awaitCheck === 'any-pending' ||
        (entry.promise instanceof OwnedPromise && entry.promise.subscribed),
    )
  ) {
    faults.push({ kind: 'awaits-foreign' });
  }

  const base = { reads: [...state.reads], awaits: [...state.awaits] };
  if (faults.length > 0) {
    return { ...base, intents: [], verdict: { kind: 'hold', reason: 'flow fault' }, faults };
  }
  const verdict: EvaluationVerdict =
    state.settled.kind === 'returned' && state.settled.value !== undefined
      ? state.settled.value
      : { kind: 'waiting' };
  return {
    ...base,
    intents: state.intents,
    verdict: pickHoldWhenStuck(verdict, state.intents, state.awaits),
    faults,
  };
}

function pickHoldWhenStuck(
  verdict: EvaluationVerdict,
  intents: readonly Intent[],
  awaits: ReadonlySet<string>,
): EvaluationVerdict {
  if (verdict.kind !== 'waiting') {
    return verdict;
  }
  const canSettle =
    awaits.size > 0 ||
    intents.some(
      (intent) => intent.kind === 'file' || (intent.kind === 'start' && intent.state !== 'used-up'),
    );
  if (canSettle) {
    return verdict;
  }
  const usedUp = intents.some((intent) => intent.kind === 'start' && intent.state === 'used-up');
  return { kind: 'hold', reason: usedUp ? 'attempts used up' : 'nothing to wait for' };
}

function pickRunState(entry: KeyIndex, isGoing: boolean, attempts: number): RunState {
  if (entry.done !== null) return 'done';
  if (entry.cancelled) return 'cancelled';
  if (isGoing) return 'going';
  if (entry.failures >= attempts) return 'used-up';
  return 'none';
}

function pickResultSequence(entry: KeyIndex | undefined): number | null {
  return entry?.done?.sequence ?? entry?.ended?.sequence ?? null;
}

function emptyKeyIndex(): KeyIndex {
  return {
    done: null,
    failures: 0,
    cancelled: false,
    ended: null,
    reported: false,
    input: null,
    effect: null,
  };
}

function indexHistory(history: readonly HistoryEntry[]): Map<string, KeyIndex> {
  const index = new Map<string, KeyIndex>();
  const at = (key: string): KeyIndex => {
    const found = index.get(key);
    if (found !== undefined) return found;
    const created = emptyKeyIndex();
    index.set(key, created);
    return created;
  };
  for (const entry of history) {
    if (entry.kind === 'attempt') {
      const key = at(entry.key);
      key.effect ??= `step ${entry.step}`;
      key.input = { value: entry.input };
      if (entry.settled === 'done') key.done = entry;
      else key.failures += 1;
    } else if (entry.kind === 'cancel') {
      const key = at(entry.key);
      key.effect ??= `step ${entry.step}`;
      key.cancelled = true;
    } else if (entry.kind === 'filed-item-ended') {
      const key = at(entry.key);
      key.effect ??= 'filing';
      key.ended = entry;
    } else if (entry.kind === 'report') {
      const key = at(entry.key);
      key.effect ??= `report ${entry.report}`;
      key.reported = true;
    }
  }
  return index;
}

function collectMessages(
  history: readonly HistoryEntry[],
): Map<string, Extract<HistoryEntry, { kind: 'message' }>[]> {
  const byName = new Map<string, Extract<HistoryEntry, { kind: 'message' }>[]>();
  for (const entry of history) {
    if (entry.kind === 'message') {
      const list = byName.get(entry.name) ?? [];
      list.push(entry);
      byName.set(entry.name, list);
    }
  }
  return byName;
}
