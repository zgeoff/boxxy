import type { AnyFlow, AnyRecipe } from '@boxxy/kit';
import type { HistoryEntry, Settled } from '@boxxy/model';
import { z } from 'zod';
import { historyStates } from './history-states.ts';
import type { HistoryBuilder, HistoryState } from './types.ts';

// An attempt's version and input, which the engine never reads, and a message's sender, which a flow
// reads as `by`.
const FIXTURE_VERSION = 'fixture';
const FIXTURE_SENDER = 'fixture';

type EntryBody = HistoryEntry extends infer Entry
  ? Entry extends HistoryEntry
    ? Omit<Entry, 'sequence'>
    : never
  : never;

type ParsedValue =
  | { readonly kind: 'parsed'; readonly value: unknown }
  | { readonly kind: 'deferred'; readonly parse: () => Promise<unknown> };

// A builder over the state given. Each call returns a new builder, and leaves this one unchanged.
export function buildHistoryBuilder<K extends AnyFlow>(
  flow: K,
  state: HistoryState,
): HistoryBuilder<K> {
  const append = (body: EntryBody, parsed: ParsedValue | null = null): HistoryBuilder<K> => {
    const sequence = (state.entries.at(-1)?.sequence ?? 0) + 1;

    return buildHistoryBuilder(flow, {
      entries: [...state.entries, { ...body, sequence }],

      // a settled attempt is no longer going
      going:
        body.kind === 'attempt'
          ? state.going.filter((going) => going.key !== body.key)
          : state.going,
      deferredValues:
        parsed?.kind === 'deferred'
          ? new Map([...state.deferredValues, [sequence, parsed.parse]])
          : state.deferredValues,
    });
  };

  const buildAttempt = (
    handle: string,
    key: string,
    settled: Settled,
    value: unknown,
  ): EntryBody => {
    const recipe = getRecipe(flow, handle);

    // A returned attempt writes no entry but takes a number, so a pulled history can skip one.
    const attempt =
      Math.max(
        0,
        ...state.entries.map((entry) =>
          entry.kind === 'attempt' && entry.key === key ? entry.attempt : 0,
        ),
      ) + 1;

    return {
      kind: 'attempt',
      key,
      step: recipe.step.name,
      recipe: recipe.name,
      version: FIXTURE_VERSION,
      attemptId: `${key}#${attempt}`,
      attempt,
      input: null,
      settled,
      value,
    };
  };

  const builder: HistoryBuilder<K> = {
    done: (handle, key, outcome, value) => {
      const outcomes = getRecipe(flow, handle).step.outcomes;
      const schema = Object.hasOwn(outcomes, outcome) ? outcomes[outcome] : undefined;

      if (schema === undefined) {
        throw new Error(`The step of handle "${handle}" has no outcome "${outcome}".`);
      }

      const parsed = parseValue(schema, value);

      return append(
        buildAttempt(handle, key, { kind: 'done', outcome }, pickValue(parsed)),
        parsed,
      );
    },
    failed: (handle, key, how = 'failed') => {
      const settled: Settled =
        how === 'failed' ? { kind: 'failed', cause: 'failed in a fixture' } : { kind: how };

      return append(buildAttempt(handle, key, settled, null));
    },
    cancelled: (handle, key) =>
      append({ kind: 'cancel', key, step: getRecipe(flow, handle).step.name }),
    going: (handle, key) =>
      buildHistoryBuilder(flow, {
        ...state,
        going: [
          ...state.going,
          { key, effect: { kind: 'step', step: getRecipe(flow, handle).step.name } },
        ],
      }),
    filedItemEnded: (key, reason) => append({ kind: 'filed-item-ended', key, reason, value: null }),
    message: (name, value) => {
      const receives = flow.receives ?? {};
      const schema = Object.hasOwn(receives, name) ? receives[name] : undefined;

      if (schema === undefined) {
        throw new Error(`The flow "${flow.name}" receives no message "${name}".`);
      }

      const parsed = parseValue(schema, value);

      return append(
        { kind: 'message', name, value: pickValue(parsed), by: FIXTURE_SENDER },
        parsed,
      );
    },
    retry: (key) => append({ kind: 'retry', key }),
    close: (reason) => append({ kind: 'close', reason }),
  };

  historyStates.set(builder, state);

  return builder;
}

function getRecipe(flow: AnyFlow, handle: string): AnyRecipe {
  const recipe = Object.hasOwn(flow.recipes, handle) ? flow.recipes[handle] : undefined;

  if (recipe === undefined) {
    throw new Error(`The flow "${flow.name}" has no step handle "${handle}".`);
  }

  return recipe;
}

// A schema with an async refinement can't parse synchronously, so `evaluate` parses that value.
function parseValue(schema: z.ZodType, value: unknown): ParsedValue {
  try {
    return { kind: 'parsed', value: schema.parse(value) };
  } catch (error) {
    if (error instanceof z.core.$ZodAsyncError) {
      return { kind: 'deferred', parse: () => schema.parseAsync(value) };
    }

    throw error;
  }
}

function pickValue(parsed: ParsedValue): unknown {
  return parsed.kind === 'parsed' ? parsed.value : null;
}
