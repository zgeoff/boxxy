import { describeThrown } from '@boxxy/engine';
import type { DeploymentManifest, Result } from '@boxxy/engine';
import type {
  AttemptRef,
  HostedAttempt,
  Reading,
  Settled,
  StartRequest,
  Touched,
  Usage,
  WorkerPort,
} from '@boxxy/model';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import type {
  AttemptState,
  DispatchStore,
  FactDraft,
  ReturnReason,
  SettleWrite,
  StoreTransaction,
  StoredAttempt,
} from '../types.ts';
import { describeUnsaved } from '../utils/describe-unsaved.ts';
import { pickPluginSettings } from '../utils/pick-plugin-settings.ts';
import { isAttemptMove } from './is-attempt-move.ts';
import { isAttemptOpen } from './is-attempt-open.ts';
import { pickBackoff } from './pick-backoff.ts';
import { pickReadingMove } from './pick-reading-move.ts';
import { pickStartMove } from './pick-start-move.ts';
import type { AttemptMove } from './types.ts';

export interface AttemptTickInput {
  readonly store: DispatchStore;

  // the worker the attempt's recipe names
  readonly worker: WorkerPort;
  readonly attempt: StoredAttempt;

  // the recipe's; null for no timeout
  readonly timeoutMinutes: number | null;

  // ms since the epoch
  readonly now: number;

  // the name of the plug-in that declares the worker
  readonly plugin: string;

  // each plug-in's settings in the manifest of the version the attempt was claimed under
  readonly pluginSettings: DeploymentManifest['pluginSettings'];

  // The start request for the attempt, built from the version it was claimed under. The tick adds
  // the worker's plug-in settings.
  readonly readStartRequest: (
    attempt: StoredAttempt,
  ) => Promise<Omit<StartRequest, 'pluginSettings'>>;

  // Parses a `done` value with the outcome's schema in the version the attempt was claimed under.
  // A failure is the schema's issues, or an outcome the step lacks.
  readonly parseOutcome: (
    attempt: StoredAttempt,
    outcome: string,
    value: unknown,
  ) => Promise<Result<unknown, readonly string[]>>;
}

export interface AttemptReturnInput extends AttemptEndInput {
  readonly reason: ReturnReason;
}

// Returns an open attempt through the write path of a tick: the item is marked stale, the seats are
// freed, no pool backs off, and a cancel that committed first settles the attempt as `cancelled`.
// Returns the attempt's state after the write.
export function runAttemptReturn(input: AttemptReturnInput): Promise<AttemptState> {
  return writeEnd(input, {
    kind: 'return',
    reason: input.reason,
    detail: null,
    usage: input.attempt.usage,
    backoff: false,
  });
}

// Moves one open attempt on by one call to its worker, and returns its state after the tick. Each
// write runs in its own store transaction, which reads the attempt again, so a cancel that
// committed first settles the attempt as `cancelled`.
export async function runAttemptTick(input: AttemptTickInput): Promise<AttemptState> {
  // A cancelled attempt is stopped even before its start's answer is stored, since the start may
  // have reached the worker.
  if (input.attempt.state === 'starting') {
    return input.attempt.cancelled
      ? runMove(input, { kind: 'stop', settled: { kind: 'cancelled' }, usage: null })
      : runStart(input);
  }

  const move = await readMove(input);

  return runMove(input, move);
}

function runMove(input: AttemptTickInput, move: AttemptMove): Promise<AttemptState> {
  return match(move)
    .returnType<Promise<AttemptState>>()
    .with({ kind: 'start' }, (started) =>
      writeOpenState(input, 'running', async (transaction, current) => {
        // a tick over a stale copy got the worker's first answer again, which the store holds
        if (current === 'running') {
          return;
        }

        await transaction.writeAttemptState({
          attemptId: input.attempt.attemptId,
          state: 'running',
          started: { session: started.session, recorded: started.recorded, startedAt: input.now },
        });

        await transaction.writeFact({
          fact: {
            type: 'attempt.started',
            ...toEnvelope(input.attempt),
            attempt: toAttemptRef(input.attempt),
            recorded: started.recorded,
          },
          at: input.now,
        });
      }),
    )
    .with({ kind: 'reconcile' }, () =>
      writeOpenState(input, 'reconciling', (transaction) =>
        transaction.writeAttemptState({ attemptId: input.attempt.attemptId, state: 'reconciling' }),
      ),
    )
    .with({ kind: 'start-again' }, () => runStart(input))
    .with({ kind: 'keep-going' }, (going) =>
      writeOpenState(input, 'running', async (transaction, current) => {
        if (current !== 'running') {
          await transaction.writeAttemptState({
            attemptId: input.attempt.attemptId,
            state: 'running',
          });
        }

        await transaction.writeAttemptReading({
          attemptId: input.attempt.attemptId,
          usage: going.usage,
          lastActivityAt: going.lastActivityAt,
        });
      }),
    )
    .with({ kind: 'stop' }, async (stop) => {
      await input.worker.stop(toHosted(input.attempt));

      return writeEnd(input, {
        kind: 'settle',
        settled: stop.settled,
        value: null,
        usage: stop.usage,
        touched: [],
      });
    })
    .with({ kind: 'close' }, (close) => runClose(input, close))
    .with({ kind: 'fail' }, (fail) =>
      writeEnd(input, {
        kind: 'settle',
        settled: { kind: 'failed', cause: fail.cause },
        value: null,
        usage: fail.usage,
        touched: fail.touched,
      }),
    )
    .with({ kind: 'return' }, (returned) => writeEnd(input, returned))
    .exhaustive();
}

// Writes an open state in one transaction, after reading the attempt again. An attempt that
// settled or returned in the meantime keeps its state, and a cancel that committed first leaves the
// attempt for the next tick to stop.
function writeOpenState(
  input: AttemptTickInput,
  state: 'reconciling' | 'running' | 'closing',
  write: (transaction: StoreTransaction, current: AttemptState) => Promise<void>,
): Promise<AttemptState> {
  return input.store.withTransaction(async (transaction) => {
    const current = await readCurrent(transaction, input.attempt.attemptId);

    if (!isAttemptOpen(current.state)) {
      return current.state;
    }

    invariant(
      current.state === state || isAttemptMove(current.state, state),
      `an attempt never moves from ${current.state} to ${state}`,
    );

    await write(transaction, current.state);

    return state;
  });
}

async function readCurrent(
  transaction: StoreTransaction,
  attemptId: string,
): Promise<StoredAttempt> {
  const current = await transaction.readAttempt(attemptId);

  invariant(current, `the attempt ${attemptId} is not in the store`);

  return current;
}

function toEnvelope(attempt: StoredAttempt): Pick<FactDraft, 'item' | 'version' | 'try'> {
  return { item: attempt.item, version: attempt.version, try: attempt.try };
}

function toAttemptRef(attempt: StoredAttempt): AttemptRef {
  return {
    itemType: attempt.itemType,
    flow: attempt.flow,
    step: attempt.step,
    key: attempt.key,
    attemptId: attempt.attemptId,
    attempt: attempt.attempt,
  };
}

// A second start under the same attempt id starts nothing, so a start the worker already took
// answers with the first start's answer.
async function runStart(input: AttemptTickInput): Promise<AttemptState> {
  const request = await input.readStartRequest(input.attempt);

  const outcome = await input.worker.start({
    ...request,
    pluginSettings: pickPluginSettings(input.pluginSettings, input.plugin),
  });

  return runMove(input, pickStartMove(outcome));
}

function toHosted(attempt: StoredAttempt): HostedAttempt {
  return { attemptId: attempt.attemptId, session: attempt.session };
}

type AttemptEndInput = Pick<AttemptTickInput, 'store' | 'attempt' | 'now'>;

type AttemptEnd =
  | {
      readonly kind: 'settle';
      readonly settled: Settled;
      readonly value: unknown;
      readonly usage: Usage | null;
      readonly touched: Touched;
    }
  | {
      readonly kind: 'return';
      readonly reason: ReturnReason;
      readonly detail: string | null;
      readonly usage: Usage | null;
      readonly backoff: boolean;
    };

// Settles or returns the attempt in one transaction, after reading it again. A cancel that
// committed first settles it as `cancelled`, with the usage this end carries.
function writeEnd(input: AttemptEndInput, end: AttemptEnd): Promise<AttemptState> {
  return input.store.withTransaction(async (transaction) => {
    const current = await readCurrent(transaction, input.attempt.attemptId);

    if (!isAttemptOpen(current.state)) {
      return current.state;
    }

    const final: AttemptEnd = current.cancelled
      ? {
          kind: 'settle',
          settled: { kind: 'cancelled' },
          value: null,
          usage: end.usage,
          touched: end.kind === 'settle' ? end.touched : [],
        }
      : end;

    return match(final)
      .returnType<Promise<AttemptState>>()
      .with({ kind: 'settle' }, async (settle) => {
        const state = getSettledState(settle.settled);

        invariant(
          isAttemptMove(current.state, state),
          `an attempt never moves from ${current.state} to ${state}`,
        );

        await transaction.writeSettle({
          attemptId: current.attemptId,
          state,
          settled: settle.settled,
          value: settle.value,
          usage: settle.usage,
          touched: settle.touched,
        });

        // An attempt with no reading has no known usage, and the fact never claims a zero.
        await transaction.writeFact({
          fact: {
            type: 'attempt.settled',
            ...toEnvelope(current),
            attempt: toAttemptRef(current),
            how: settle.settled,
            value: settle.value ?? null,
            usage: settle.usage ?? { kind: 'unavailable' },
            touched: settle.touched,
          },
          at: input.now,
        });

        // An attempt that ran to its end ends the pool's returns in a row.
        if (state !== 'cancelled') {
          await transaction.removePoolBackoff(current.pool);
        }

        return state;
      })
      .with({ kind: 'return' }, async (returned) => {
        invariant(
          isAttemptMove(current.state, 'returned'),
          `an attempt never moves from ${current.state} to returned`,
        );

        await transaction.writeReturn({
          attemptId: current.attemptId,
          reason: returned.reason,
          detail: returned.detail,
          usage: returned.usage,
        });

        await transaction.writeFact({
          fact: {
            type: 'attempt.returned',
            ...toEnvelope(current),
            attempt: toAttemptRef(current),
            reason: returned.reason,
            detail: returned.detail,
            usage: returned.usage,
          },
          at: input.now,
        });

        if (returned.backoff) {
          const backoffs = await transaction.readPoolBackoffs();

          await transaction.writePoolBackoff(
            current.pool,
            pickBackoff(backoffs.get(current.pool), input.now),
          );
        }

        return 'returned';
      })
      .exhaustive();
  });
}

function getSettledState(settled: Settled): SettleWrite['state'] {
  return match(settled.kind)
    .returnType<SettleWrite['state']>()
    .with('done', () => 'succeeded')
    .with('failed', 'timed-out', () => 'failed')
    .with('cancelled', () => 'cancelled')
    .exhaustive();
}

// The worker reported a result: the attempt is `closing` while the outcome's value is parsed, outside
// any store transaction, since the parse runs deployment code.
async function runClose(
  input: AttemptTickInput,
  close: Extract<AttemptMove, { kind: 'close' }>,
): Promise<AttemptState> {
  const closing = await writeOpenState(input, 'closing', (transaction) =>
    transaction.writeAttemptState({ attemptId: input.attempt.attemptId, state: 'closing' }),
  );

  if (closing !== 'closing') {
    return closing;
  }

  const parsed = await readOutcomeValue(input, close);

  const end = match(parsed)
    .returnType<Pick<Extract<AttemptEnd, { kind: 'settle' }>, 'settled' | 'value'>>()
    .with({ ok: true }, (kept) => ({
      settled: { kind: 'done', outcome: close.outcome },
      value: kept.value,
    }))
    .with({ ok: false }, (refused) => ({
      settled: { kind: 'failed', cause: refused.failure.join('; ') },
      value: null,
    }))
    .exhaustive();

  return writeEnd(input, { kind: 'settle', ...end, usage: close.usage, touched: close.touched });
}

// Parses the outcome's value, and refuses one that can't reach the evaluator or the store.
async function readOutcomeValue(
  input: AttemptTickInput,
  close: Extract<AttemptMove, { kind: 'close' }>,
): Promise<Result<unknown, readonly string[]>> {
  let value: unknown;

  try {
    value = structuredClone(close.value);
  } catch (error) {
    return {
      ok: false,
      failure: [`the worker gave a value that can't leave its process: ${describeThrown(error)}`],
    };
  }

  const parsed = await input.parseOutcome(input.attempt, close.outcome, value);

  if (!parsed.ok) {
    return parsed;
  }

  const unsaved = describeUnsaved(parsed.value);

  return unsaved === null ? parsed : { ok: false, failure: [unsaved] };
}

async function readMove(input: AttemptTickInput): Promise<AttemptMove> {
  try {
    const reading = await input.worker.read(toHosted(input.attempt));

    return pickMove(input, reading);
  } catch (error) {
    // A cancel and a timeout stop the attempt whatever the worker reports, so neither waits for a
    // worker that fails its reads or never answers them.
    const move = pickMove(input, {
      kind: 'going',
      lastActivityAt: input.now,
      usage: input.attempt.usage ?? { kind: 'unavailable' },
    });

    if (move.kind !== 'stop') {
      throw error;
    }

    return move;
  }
}

function pickMove(input: AttemptTickInput, reading: Reading): AttemptMove {
  return pickReadingMove({
    attempt: input.attempt,
    reading,
    timeoutMinutes: input.timeoutMinutes,
    now: input.now,
  });
}
