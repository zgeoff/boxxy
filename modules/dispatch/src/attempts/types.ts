import type { ReturnReason, Settled, Touched, Usage, WorkerPort } from '@boxxy/model';

// the worker the claim named and the function or process its recipe runs; null for a worker no
// plug-in hosts
export type FindForgetWorker = (worker: string, runs: string | null) => WorkerPort | null;

// What dispatch does with a worker's answer. `start`: the worker answered the start.
export type AttemptMove =
  | {
      readonly kind: 'start';
      readonly session: string | null;
      readonly recorded: Readonly<Record<string, string>>;

      // true when the worker began a new session in place of the one the attempt continues
      readonly fresh: boolean;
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

// One attempt of an open item, with the link its claim recorded to the attempt it continues.
export interface SessionLink {
  readonly attemptId: string;
  readonly item: string;

  // `recorded` with the attempt the claim took as its predecessor, or null when it continues none;
  // `unrecorded` for an attempt with a `continues` key claimed before the store kept the link
  readonly continued:
    | { readonly kind: 'recorded'; readonly attemptId: string | null }
    | { readonly kind: 'unrecorded' };

  // true while the attempt has not settled or returned
  readonly open: boolean;

  // true when no later attempt was claimed under the attempt's key on its item
  readonly newest: boolean;
}

export interface ForgettableAttempt {
  readonly attemptId: string;
  readonly item: string;
  readonly session: string | null;

  // the worker the claim named; null for an attempt claimed before the store kept it, whose claim
  // fact the store could not find
  readonly worker: string | null;

  // the function or process the claim's recipe runs; null for any other worker
  readonly function: string | null;

  // the error of the latest forget that failed; null when none has failed
  readonly failure: string | null;
}
