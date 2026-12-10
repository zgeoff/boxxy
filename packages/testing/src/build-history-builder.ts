import type { AnyFlow, AnyRecipe } from '@boxxy/kit';
import type { HistoryEntry, Settled } from '@boxxy/model';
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

// A builder over the state given. Each call returns a new builder, and leaves this one unchanged.
export function buildHistoryBuilder<K extends AnyFlow>(
  flow: K,
  state: HistoryState,
): HistoryBuilder<K> {
  const append = (body: EntryBody): HistoryBuilder<K> =>
    buildHistoryBuilder(flow, {
      entries: [...state.entries, { ...body, sequence: (state.entries.at(-1)?.sequence ?? 0) + 1 }],
      going: state.going,
    });

  const buildAttempt = (
    handle: string,
    key: string,
    settled: Settled,
    value: unknown,
  ): EntryBody => {
    const recipe = getRecipe(flow, handle);

    const attempt =
      state.entries.filter((entry) => entry.kind === 'attempt' && entry.key === key).length + 1;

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
      const schema = getRecipe(flow, handle).step.outcomes[outcome];

      if (schema === undefined) {
        throw new Error(`The step of handle "${handle}" has no outcome "${outcome}".`);
      }

      return append(buildAttempt(handle, key, { kind: 'done', outcome }, schema.parse(value)));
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
        entries: state.entries,
        going: [
          ...state.going,
          { key, effect: { kind: 'step', step: getRecipe(flow, handle).step.name } },
        ],
      }),
    filedItemEnded: (key, reason) => append({ kind: 'filed-item-ended', key, reason, value: null }),
    message: (name, value) => {
      const schema = flow.receives?.[name];

      if (schema === undefined) {
        throw new Error(`The flow "${flow.name}" receives no message "${name}".`);
      }

      return append({ kind: 'message', name, value: schema.parse(value), by: FIXTURE_SENDER });
    },
    retry: (key) => append({ kind: 'retry', key }),
    close: (reason) => append({ kind: 'close', reason }),
  };

  historyStates.set(builder, state);

  return builder;
}

function getRecipe(flow: AnyFlow, handle: string): AnyRecipe {
  const recipe = flow.recipes[handle];

  if (recipe === undefined) {
    throw new Error(`The flow "${flow.name}" has no step handle "${handle}".`);
  }

  return recipe;
}
