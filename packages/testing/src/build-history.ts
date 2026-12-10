import type { AnyFlow } from '@boxxy/kit';
import { buildHistoryBuilder } from './build-history-builder.ts';
import type { HistoryBuilder } from './types.ts';

// An empty history of an item on the flow, for a test to add entries to.
export function buildHistory<K extends AnyFlow>(flow: K): HistoryBuilder<K> {
  return buildHistoryBuilder(flow, { entries: [], going: [], deferredValues: new Map() });
}
