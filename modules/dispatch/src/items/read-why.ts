import type { FlowFault } from '@boxxy/engine';
import type { ItemVersion } from '@boxxy/model';
import type { AwaitingItem, DispatchStore, EvaluationRead, Policy } from '../types.ts';
import type { WantedState } from './collect-wanted-states.ts';
import { collectWantedStates } from './collect-wanted-states.ts';

export interface WhyInput {
  readonly store: DispatchStore;
  readonly key: string;

  // the live version's limits and pools
  readonly policy: Policy;

  // ms since the epoch
  readonly now: number;
}

// An item with no stored evaluation yet answers an empty `version`, its cause as `trigger`, and
// `waiting`.
export type Why =
  | {
      readonly kind: 'why';
      readonly itemVersion: ItemVersion;
      readonly evaluation: EvaluationRead;

      // an ended item awaits none
      readonly awaiting: readonly AwaitingItem[];
      readonly wanted: WantedState[];

      // the faults of the stored evaluation
      readonly faults: readonly FlowFault[];
    }
  | { readonly kind: 'not-found' };

// Reads why the item is where it is from stored data alone, in one store transaction: its stored
// evaluation, the messages it awaits, and each of its runs with what it waits behind and its
// newest return's reason. It evaluates nothing.
export function readWhy(input: WhyInput): Promise<Why> {
  return input.store.withTransaction(async (transaction) => {
    const item = await transaction.readItem(input.key);

    if (item === null) {
      return { kind: 'not-found' };
    }

    const stored = await transaction.readEvaluation(item.key);
    const cause = await transaction.readCause(item.key);

    const evaluation: EvaluationRead = stored ?? {
      version: '',
      flow: item.flow,
      trigger: cause ?? 0,
      verdict: { kind: 'waiting' },
      reads: [],
      awaits: [],
    };

    const wanted = collectWantedStates({
      item: item.key,
      verdict: evaluation.verdict,
      runs: await transaction.readWantedRuns(),
      attempts: await transaction.readOpenAttempts(),
      seatCounts: await transaction.readSeatCounts(),
      policy: input.policy,
      backoffs: await transaction.readPoolBackoffs(),
      now: input.now,
      returns: await transaction.readReturns(item.key),
    });

    const awaiting = await transaction.readAwaitingItems(item.key);
    const faults = await transaction.readFaults(item.key);

    return { kind: 'why', itemVersion: item.version, evaluation, awaiting, wanted, faults };
  });
}
