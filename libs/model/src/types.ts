import type { Fact } from './fact-schema.ts';
import type { Settled } from './settled-schema.ts';
import type { Usage } from './usage-schema.ts';

// `sequence` counts the entries of one item, from 1. The store keeps each entry beside the record
// sequence of the fact written with it, which `run.wanted` gives in `reads`.
export type HistoryEntry =
  | {
      readonly kind: 'attempt';
      readonly sequence: number;
      readonly key: string;
      readonly step: string;
      readonly recipe: string;
      readonly version: string;
      readonly attemptId: string;
      readonly attempt: number;
      readonly input: unknown;
      readonly settled: Settled;

      // for `done`, the value as that version's outcome schema parsed it; no later version parses it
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
  | { readonly kind: 'retry'; readonly sequence: number; readonly key: string }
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
      readonly by: string;
    }
  | { readonly kind: 'close'; readonly sequence: number; readonly reason: string };

// What an item runs on, set when it is filed and never changed: whichever version is live, or one
// pinned version, a draft's hash.
export type ItemVersion =
  | { readonly kind: 'live' }
  | { readonly kind: 'pinned'; readonly version: string };

export interface FactSink {
  // unique in the server's configuration; the sender stores one cursor under it
  readonly name: string;

  // one batch, in the order given; the sink never sees a batch split or reordered
  readonly send: (facts: readonly Fact[]) => Promise<SinkAnswer>;
}

export type SinkAnswer =
  | { readonly kind: 'stored' }
  | {
      // the batch may or may not be stored
      readonly kind: 'retry';
      readonly reason: string;
    }
  | { readonly kind: 'refused-batch'; readonly status: number; readonly reason: string }
  | { readonly kind: 'refused-sink'; readonly status: number; readonly reason: string };

// Turns a deployment's source files, path to bytes, into one module. A bundler refuses each import
// outside the allowed list, and gives each refusal and each build error as one message.
export interface Bundler {
  readonly bundle: (files: ReadonlyMap<string, Uint8Array>) => Promise<Bundled>;
}

export type Bundled =
  | { readonly ok: true; readonly value: Uint8Array }
  | { readonly ok: false; readonly failure: readonly string[] };

// One adapter per worker a plug-in declares. Every call is safe to send twice: after a call that
// failed with no answer, dispatch reads the attempt before it calls again.
export interface WorkerPort {
  readonly start: (request: StartRequest) => Promise<StartOutcome>;
  readonly read: (attempt: HostedAttempt) => Promise<Reading>;

  // keeps what the attempt wrote
  readonly stop: (attempt: HostedAttempt) => Promise<'stopped' | 'absent'>;

  // frees what the worker kept
  readonly forget: (attempt: HostedAttempt) => Promise<'forgotten' | 'absent'>;
}

export interface StartRequest {
  // the idempotency key: a second start with it starts nothing
  readonly attemptId: string;
  readonly step: string;

  // the function or process the recipe names, for `fn` and `proc`
  readonly function: string | null;

  // the recipe's settings, parsed by the worker's schema
  readonly settings: unknown;

  // the deployment's settings for the worker's own plug-in, parsed by that plug-in's schema; null
  // when the deployment sets none
  readonly pluginSettings: unknown;

  // each file the settings' `deploymentFile()` fields name, from the claimed version: path to text
  readonly files: Readonly<Record<string, string>>;

  // parsed by the step's input schema
  readonly input: unknown;

  // For a worker that asks its agent for structured output: a JSON Schema draft-07 object whose one
  // required property, `result`, is the union of the step's outcomes, each `{ outcome, value }`. The
  // worker passes it unchanged, and reports the `result` it gets back as its `done` reading.
  readonly outcomes: unknown;
  readonly context: RunContext;

  // The attempt whose session this one picks up: the run's own earlier attempt that a `not-now` return
  // ended with a session, or else the newest attempt of the run that the flow's `continues` names.
  // Null for a fresh session.
  readonly continues: HostedAttempt | null;

  // For an item on a draft, the try it runs for; null for every other item. A worker that writes
  // confines its writes to the try, as its plug-in defines.
  readonly try: { readonly id: string } | null;

  // for a try that runs a past run again: what that run's worker recorded at its start
  readonly rerun: Readonly<Record<string, string>> | null;
}

// what the core knows of the item, for a worker that needs it, such as to name a session
export interface RunContext {
  readonly item: string;
  readonly title: string;
  readonly fields: Readonly<Record<string, string>>;
}

export interface HostedAttempt {
  readonly attemptId: string;

  // the worker's own name for what runs the attempt
  readonly session: string | null;
}

// `recorded`: what a later run needs to start from the same place, such as a commit
export type StartOutcome =
  | {
      readonly kind: 'started';
      readonly session: string | null;
      readonly recorded: Readonly<Record<string, string>>;
    }
  | {
      readonly kind: 'refused';

      // `not-now`: only for a condition of the host or the account, which stops every run alike and
      // passes without a change to this run, because it pauses the pool and boxxy tries the run again
      // with no cap. `other`: for anything about this one run.
      readonly cause: 'not-now' | 'other';
      readonly reason: string;
    }

  // the call failed with no answer
  | { readonly kind: 'unknown'; readonly reason: string };

// `usage`: totals for this attempt alone
export type Reading =
  | { readonly kind: 'going'; readonly lastActivityAt: number; readonly usage: Usage }
  | {
      readonly kind: 'done';
      readonly outcome: string;
      readonly value: unknown;
      readonly usage: Usage;
      readonly touched?: Touched;
    }
  | {
      readonly kind: 'failed';
      readonly reason: string;
      readonly usage: Usage;
      readonly touched?: Touched;
    }

  // Only for a condition of the host or the account, which stops every run alike and passes without
  // a change to this run, because it pauses the pool and boxxy tries the run again with no cap. Give
  // `failed` for anything about this one run.
  | {
      // the run's next attempt continues the session when the worker can, so keep it until `forget`
      readonly kind: 'not-now';

      // boxxy shows it to people, and never reads it
      readonly reason: string;
      readonly usage: Usage;
    }

  // the worker has no trace of the attempt
  | { readonly kind: 'gone' };

// The outside things the attempt read or changed, as entity ids a consumer can join on, in the form
// the facts define. A worker reports them when it can tell.
export type Touched = readonly string[];
