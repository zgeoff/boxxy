import type { AnyFlow, AnyItemType, Filing, ItemBase, SortKey } from '@boxxy/kit';
import type { HistoryEntry } from '@boxxy/model';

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

  // Each key's count of `attempt.returned` facts since its latest `retry` entry, because a returned
  // attempt writes no history entry. A key with no returns is left out.
  readonly returned: Readonly<Record<string, number>>;

  // Runs every microtask the flow queues, and every microtask those queue. The evaluator passes it
  // in, because a pure lib can't reach the runtime's queue.
  readonly drain: () => Promise<void> | void;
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

// an evaluator request that can pass its time limit while the server refreshes an item
export type TimedRequest = 'evaluate' | 'route' | 'order';

// `held` and `asked` in `key-reused`: the effect the key already names and the one the flow asked
// for, each `step <name>`, `filing` or `report <name>`
export type FlowFault =
  | { readonly kind: 'threw'; readonly message: string }

  // set by the server, never by `evaluate`: the evaluator request that passed its limit, or null
  // when the stored fault names none
  | {
      readonly kind: 'timed-out';
      readonly limitMs: number;
      readonly request: TimedRequest | null;
    }

  // pending after the drain with no handle or message pending
  | { readonly kind: 'foreign-await' }
  | {
      readonly kind: 'key-reused';
      readonly key: string;
      readonly held: string;
      readonly asked: string;
    }
  | {
      readonly kind: 'input-refused';
      readonly key: string;
      readonly step: string;
      readonly issues: readonly string[];
    }
  | {
      readonly kind: 'report-refused';
      readonly key: string;
      readonly report: string;
      readonly issues: readonly string[];
    }

  // the item's fields
  | { readonly kind: 'fields-refused'; readonly issues: readonly string[] }
  | { readonly kind: 'continues-unknown'; readonly key: string; readonly continues: string }

  // its worker can't continue
  | { readonly kind: 'cannot-continue'; readonly key: string; readonly recipe: string }

  // set by the refresh loop, which knows the version's item types
  | { readonly kind: 'unknown-item-type'; readonly key: string; readonly filedType: string }

  // set by the refresh loop: the filed item's fields
  | { readonly kind: 'filing-refused'; readonly key: string; readonly issues: readonly string[] }

  // from the explorer alone: every run settled, and the flow neither ended, held nor asked for more
  | { readonly kind: 'stuck'; readonly path: readonly string[] };
