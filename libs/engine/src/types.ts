import type { AnyFlow, AnyItemType, AnySource, Filing, ItemBase, SortKey } from '@boxxy/kit';
import type { HistoryEntry, ReturnReason } from '@boxxy/model';
import type { z } from 'zod';
import type { flowFaultSchema, timedRequestSchema } from './faults/flow-fault-schema.ts';

// The effect that holds a key: a step's run or a filed item.
export type GoingEffect =
  | { readonly kind: 'step'; readonly step: string }
  | { readonly kind: 'file'; readonly itemType: string };

export interface EvaluateInput {
  // the flow the item was routed to at filing
  readonly flow: AnyFlow;

  // its schema parses the item's stored fields first
  readonly itemType: AnyItemType;

  // `fields` as stored, which the flow's `input` then parses
  readonly item: ItemBase;

  // oldest first
  readonly history: readonly HistoryEntry[];

  // Each key with an attempt that has not settled, and each key of a filed item that is open, with
  // the effect that holds the key, so the replay check sees a claim before its history entry.
  readonly going: readonly { readonly key: string; readonly effect: GoingEffect }[];

  // Each key's returns since its latest `retry` entry, because a returned attempt writes no history
  // entry. A key with no returns is left out.
  readonly returned: Readonly<Record<string, KeyReturns>>;

  // Runs every microtask the flow queues, and every microtask those queue. The evaluator passes it
  // in, because a pure lib can't reach the runtime's queue.
  readonly drain: () => Promise<void> | void;
}

export interface KeyReturns {
  // the `lost` ones, which alone count against the recipe's `returnedMax`
  readonly lostCount: number;

  // the newest return's; null for a return the store recorded no reason for
  readonly lastReason: ReturnReason | null;

  // the worker's words for the newest return; null when it gave none
  readonly lastDetail: string | null;
}

export interface Evaluation {
  // One per key the flow started that holds no kept result and no cancel, then each cancel, filing
  // and report, in the order the flow asked.
  readonly intents: readonly Intent[];
  readonly verdict: EvaluationVerdict;

  // every key the flow started, peeked at, cancelled, filed or reported under, whether or not the
  // history holds it
  readonly reads: readonly string[];

  // the name of each message the flow awaits and the history doesn't yet hold
  readonly awaits: readonly string[];
  readonly faults: readonly FlowFault[];
}

export interface ItemEvaluation extends Evaluation {
  // the item's fields as its type's schema parsed them, defaults included; null when the evaluation
  // wants no run
  readonly itemFields: Readonly<Record<string, unknown>> | null;
}

export interface StartIntent {
  readonly kind: 'start';
  readonly key: string;

  // the step's name
  readonly step: string;

  // the recipe's name
  readonly recipe: string;

  // only `wanted` gets a wanted run
  readonly state: 'wanted' | 'going' | 'used-up';

  // parsed by the step's input schema
  readonly input: unknown;
  readonly continues: string | null;
  readonly fields: Readonly<Record<string, string>>;
}

export type Intent =
  | StartIntent

  // only for a key with no cancel entry yet
  | { readonly kind: 'cancel'; readonly key: string }

  // `filing.key` is the key the flow filed under; the refresh loop scopes a try item's key to its try
  | { readonly kind: 'file'; readonly key: string; readonly filing: Filing }

  // only for a key with no report entry yet; `value` parsed by the report's schema
  | {
      readonly kind: 'report';
      readonly key: string;
      readonly report: string;
      readonly value: unknown;
    };

export type Result<Value, Failure> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly failure: Failure };

export interface RouteInput {
  readonly itemType: AnyItemType;

  // `fields` as filed, which the item type's schema parses first
  readonly item: ItemBase;

  // refuses a top-level field the item type's schema would drop; set for a caller's own new filing
  readonly refuseUnknownFields: boolean;
}

export interface Routed {
  readonly flow: string;
}

export interface OrderedRun {
  // the field bag that a pool's `takes` matches
  readonly fields: Readonly<Record<string, string>>;

  // what the pool's `order` gets
  readonly view: {
    readonly item: Readonly<Record<string, unknown>>;
    readonly step: string;
    readonly recipe: string;

    // ms since the epoch
    readonly wantedAt: number;
    readonly filedAt: number;
  };
}

// `pool` is null for a run that no pool takes, and then so is `sortKey`
export interface RunPlace {
  readonly pool: string | null;
  readonly sortKey: SortKey | null;
}

export type EvaluationVerdict =
  | { readonly kind: 'waiting' }

  // `key`: the run a person's retry reopens, when the hold comes from a used-up key
  | { readonly kind: 'hold'; readonly reason: string; readonly key: string | null }
  | { readonly kind: 'end'; readonly reason: string; readonly value?: unknown };

export type TimedRequest = z.output<typeof timedRequestSchema>;

export type FlowFault = z.output<typeof flowFaultSchema>;

export interface FireInput {
  readonly source: AnySource;
  readonly at: string;

  // as the feed gave it, which the source's event schema parses first
  readonly payload: unknown;
  readonly live: readonly string[];
}
