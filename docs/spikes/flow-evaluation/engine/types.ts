// The spike's cut of the design's contracts: enough of the history, the handles and the
// evaluation to write two real flows and drive them. Schemas are left out: a value is plain data.

export type StepResult = { readonly outcome: string; readonly value: unknown };

export type HistoryEntry =
  | {
      readonly kind: 'attempt';
      readonly sequence: number;
      readonly key: string;
      readonly step: string;
      readonly input: unknown;
      // `done` keeps a result; `failed` counts against the key's attempts
      readonly settled: 'done' | 'failed';
      readonly outcome: string | null;
      readonly value: unknown;
    }
  | {
      readonly kind: 'cancel';
      readonly sequence: number;
      readonly key: string;
      readonly step: string;
    }
  | {
      readonly kind: 'filed-item-ended';
      readonly sequence: number;
      readonly key: string;
      readonly reason: string;
      readonly value: unknown;
    }
  | {
      readonly kind: 'report';
      readonly sequence: number;
      readonly key: string;
      readonly report: string;
    }
  | {
      readonly kind: 'message';
      readonly sequence: number;
      readonly name: string;
      readonly value: unknown;
    }
  | { readonly kind: 'close'; readonly sequence: number; readonly reason: string };

export type Verdict =
  | { readonly kind: 'hold'; readonly reason: string }
  | { readonly kind: 'end'; readonly reason: string; readonly value?: unknown };

export type EvaluationVerdict = Verdict | { readonly kind: 'waiting' };

export type Intent =
  | {
      readonly kind: 'start';
      readonly key: string;
      readonly step: string;
      readonly state: 'wanted' | 'going' | 'used-up';
      readonly input: unknown;
    }
  | { readonly kind: 'cancel'; readonly key: string }
  | { readonly kind: 'file'; readonly key: string; readonly type: string; readonly filing: unknown }
  | {
      readonly kind: 'report';
      readonly key: string;
      readonly report: string;
      readonly value: unknown;
    };

export type FlowFault =
  | { readonly kind: 'threw'; readonly message: string }
  | {
      readonly kind: 'key-reused';
      readonly key: string;
      readonly held: string;
      readonly asked: string;
    }
  | { readonly kind: 'input-changed'; readonly key: string }
  // the spike's addition: the flow is pending, and no pending promise the engine owns has a
  // subscriber, so it waits on something the history can never settle
  | { readonly kind: 'awaits-foreign' };

export interface Evaluation {
  readonly intents: readonly Intent[];
  readonly verdict: EvaluationVerdict;
  readonly reads: readonly string[];
  readonly awaits: readonly string[];
  readonly faults: readonly FlowFault[];
}

export interface Run<Result> extends Promise<Result> {
  readonly key: string;
  get(): Result | undefined;
  state(): 'none' | 'going' | 'done' | 'used-up' | 'cancelled';
  cancel(): void;
}

export type ItemEnd = { readonly reason: string; readonly value: unknown };

export interface StepHandle {
  start(key: string, input: unknown): Run<StepResult>;
}

export interface FlowTools {
  readonly items: { file(type: string, key: string, filing: unknown): Run<ItemEnd> };
  readonly messages: { next(name: string): Promise<unknown> };
  readonly reports: Readonly<Record<string, { send(key: string, value: unknown): void }>>;
  first<Result>(
    runs: readonly Run<Result>[],
  ): Promise<{ readonly index: number; readonly result: Result }>;
}

export type Item = {
  readonly key: string;
  readonly fields: Readonly<Record<string, unknown>>;
};

export interface Flow {
  readonly name: string;
  readonly steps: readonly string[];
  readonly reports?: readonly string[];
  readonly run: (
    item: Item,
    steps: Readonly<Record<string, StepHandle>>,
    tools: FlowTools,
  ) => Promise<Verdict | void> | Verdict | void;
}

// How the engine waits for the flow to stop moving. The spike compares three.
export type Drain = () => Promise<void> | void;

export interface EvaluateInput {
  readonly flow: Flow;
  readonly item: Item;
  readonly history: readonly HistoryEntry[];
  readonly going: readonly string[];
  readonly attempts: number; // the recipe's attempts, the same for every step in the spike
  readonly drain: Drain;
  // `kept`: the design's rule, a kept result survives a changed input. `strict`: a changed input
  // under a key with an attempt is a fault.
  readonly inputCheck?: 'kept' | 'strict';
  // How the engine tells a flow blocked on a foreign promise. `subscribed`: no pending engine
  // promise was awaited, which needs a `then` override the repo's lint refuses. `any-pending`: the
  // flow made no pending engine promise at all, which plain promises can tell.
  readonly awaitCheck?: 'subscribed' | 'any-pending';
}
