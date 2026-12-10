import type { GoingEffect } from '@boxxy/engine';
import type { AnyFlow, Flow, ItemBase } from '@boxxy/kit';
import type { HistoryEntry } from '@boxxy/model';
import type { z } from 'zod';

// A handle name is a key of the flow's `steps`, as in its `recipes`. A flow from `defineFlow` keeps
// its steps' types, so a handle, an outcome and a value narrow to what the flow declares. A flow
// typed as `AnyFlow` narrows to nothing, so the builder also checks each one when it runs.
export type HandleOf<K extends AnyFlow> = keyof K['steps'] & string;

type StepAt<K extends AnyFlow, H extends HandleOf<K>> = K['steps'][H];

export type OutcomeOf<K extends AnyFlow, H extends HandleOf<K>> = keyof StepAt<K, H>['outcomes'] &
  string;

export type ValueOf<K extends AnyFlow, H extends HandleOf<K>, O extends OutcomeOf<K, H>> = z.input<
  StepAt<K, H>['outcomes'][O]
>;

// Inferred from the flow's type argument: indexing `receives` keeps the kit's `NoInfer` wrapper,
// whose keys a type test can't resolve.
type Receives<K extends AnyFlow> =
  K extends Flow<never, NonNullable<AnyFlow['reports']>, infer Messages> ? Messages : never;

export type MessageOf<K extends AnyFlow> = keyof Receives<K> & string;

export type MessageValueOf<K extends AnyFlow, M extends MessageOf<K>> = z.input<Receives<K>[M]>;

// Each call returns a new builder with one more entry, so one fixture can branch into several.
export interface HistoryBuilder<K extends AnyFlow> {
  // a settled attempt; the value must fit the schema of the named outcome of that step
  readonly done: <H extends HandleOf<K>, O extends OutcomeOf<K, H>>(
    handle: H,
    key: string,
    outcome: O,
    value: ValueOf<K, H, O>,
  ) => HistoryBuilder<K>;
  readonly failed: (
    handle: HandleOf<K>,
    key: string,
    how?: 'failed' | 'timed-out',
  ) => HistoryBuilder<K>;
  readonly cancelled: (handle: HandleOf<K>, key: string) => HistoryBuilder<K>;

  // an attempt going now under the key, so the flow's handle reports `going`
  readonly going: (handle: HandleOf<K>, key: string) => HistoryBuilder<K>;

  // an item this one filed has ended
  readonly filedItemEnded: (key: string, reason: string) => HistoryBuilder<K>;

  // a message the item received; the value must fit the flow's `receives` schema for the name
  readonly message: <M extends MessageOf<K>>(
    name: M,
    value: MessageValueOf<K, M>,
  ) => HistoryBuilder<K>;

  // what a person did: reopened a key, or closed the item
  readonly retry: (key: string) => HistoryBuilder<K>;
  readonly close: (reason: string) => HistoryBuilder<K>;
}

// what a builder holds, in the shape the engine's `evaluate` reads
export interface HistoryState {
  readonly entries: readonly HistoryEntry[];
  readonly going: readonly { readonly key: string; readonly effect: GoingEffect }[];

  // by entry sequence, each value whose schema refines it asynchronously, parsed when evaluated
  readonly deferredValues: ReadonlyMap<number, () => Promise<unknown>>;
}

export interface LoadedHistory<K extends AnyFlow> {
  readonly item: ItemBase;
  readonly history: HistoryBuilder<K>;
}
