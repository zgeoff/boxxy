import type { Evaluation } from '@boxxy/engine';
import { evaluate as evaluateFlow } from '@boxxy/engine';
import type { AnyFlow, AnyItemType, ItemBase } from '@boxxy/kit';
import type { HistoryEntry } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { historyStates } from './history-states.ts';
import type { HistoryBuilder, HistoryState } from './types.ts';

interface EvaluateInput<K extends AnyFlow> {
  readonly flow: K;

  // `fields` as the store holds them, already parsed by the item type's schema at filing
  readonly item: ItemBase;
  readonly history: HistoryBuilder<K>;
}

// The engine's `evaluate` over a builder's history and going keys, with the item's fields parsed by
// the flow's `input` alone. It returns what the engine's returns, unchanged.
export async function evaluate<K extends AnyFlow>(input: EvaluateInput<K>): Promise<Evaluation> {
  const state = historyStates.get(input.history);

  invariant(state, 'The history must come from buildHistory or loadHistory.');

  // Stored fields have passed their item type's schema already, so a schema that keeps every field
  // leaves the flow's `input` as the only parse.
  const itemType: AnyItemType = {
    name: input.item.type,
    schema: z.looseObject({}),
    flow: input.flow,
  };

  return evaluateFlow({
    flow: input.flow,
    itemType,
    item: input.item,
    history: await resolveEntries(state),
    going: state.going,
    returned: {},
    drain: drainQueue,
  });
}

// Each entry, with each value that its schema parses asynchronously in place of the entry's value.
function resolveEntries(state: HistoryState): Promise<HistoryEntry[]> {
  return Promise.all(
    state.entries.map(async (entry) => {
      const parse = state.deferredValues.get(entry.sequence);

      return parse === undefined ? entry : { ...entry, value: await parse() };
    }),
  );
}

// setImmediate runs after the microtask queue is empty, including each microtask a microtask queued.
function drainQueue(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve);
  });
}
