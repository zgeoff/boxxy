import type { Settled, Touched, Usage } from '@boxxy/model';
import type { ReturnReason } from '../types.ts';

// What dispatch does with a worker's answer. `start`: the worker answered the start.
export type AttemptMove =
  | {
      readonly kind: 'start';
      readonly session: string | null;
      readonly recorded: Readonly<Record<string, string>>;
    }

  // the start's answer is unknown
  | { readonly kind: 'reconcile' }

  // the worker has no trace of an attempt whose start may not have reached it
  | { readonly kind: 'start-again' }
  | { readonly kind: 'keep-going'; readonly usage: Usage; readonly lastActivityAt: number }

  // stops the attempt through the worker, then settles it
  | {
      readonly kind: 'stop';
      readonly settled: Extract<Settled, { kind: 'timed-out' | 'cancelled' }>;
      readonly usage: Usage | null;
    }

  // parses the outcome's value, then settles the attempt
  | {
      readonly kind: 'close';
      readonly outcome: string;
      readonly value: unknown;
      readonly usage: Usage;
      readonly touched: Touched;
    }
  | {
      readonly kind: 'fail';
      readonly cause: string;
      readonly usage: Usage | null;
      readonly touched: Touched;
    }
  | {
      readonly kind: 'return';
      readonly reason: ReturnReason;
      readonly usage: Usage | null;

      // true when the return starts or lengthens the pool's back-off
      readonly backoff: boolean;
    };

// a wanted run or an attempt, by its item and its key
export interface RunRef {
  readonly item: string;
  readonly key: string;
}
