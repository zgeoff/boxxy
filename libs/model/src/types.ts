import type { Fact } from './fact-schema.ts';
import type { Settled } from './settled-schema.ts';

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
