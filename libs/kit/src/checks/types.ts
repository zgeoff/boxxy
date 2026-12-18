import type { z } from 'zod';
import type {
  AnyFlow,
  AnyItemType,
  AnyLimit,
  AnyPool,
  AnyRecipe,
  AnySource,
  AnyStep,
  Deployment,
} from '../types.ts';

export type Result<Value, Failure> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly failure: Failure };

export type JsonSchema = z.core.JSONSchema.JSONSchema;

// JSON Schema's `true` takes every value, and `false` takes none
export type SchemaInput = JsonSchema | boolean;

// each step's input and outcomes as JSON Schema, by step name, so the contracts cross the API
export type StepContracts = Readonly<
  Record<
    string,
    { readonly input: JsonSchema; readonly outcomes: Readonly<Record<string, JsonSchema>> }
  >
>;

// each flow's `receives` schemas as JSON Schema, by flow name, then by message name
export type ReceivesContracts = Readonly<Record<string, Readonly<Record<string, JsonSchema>>>>;

// what a version must keep: a stored outcome or message is never parsed again
export interface Contracts {
  readonly steps: StepContracts;
  readonly receives: ReceivesContracts;
}

export interface CheckInput {
  readonly deployment: Deployment;

  // the live version's contracts; null for a first load
  readonly live: Contracts | null;

  // the names of the workers the server can host
  readonly workers: readonly string[];

  // the names of the functions the server's `fn` runs
  readonly functions: readonly string[];

  // the names of the processes the server's `proc` runs
  readonly processes: readonly string[];

  // the names of the reporters the server can host
  readonly reporters: readonly string[];

  // the names of the events the server's plug-ins feed
  readonly events: readonly string[];
}

// The deployment with every name resolved. A deployment's own step takes the place of a plug-in's
// step of the same name. The engine and dispatch read only this.
export interface CheckedDeployment {
  readonly steps: ReadonlyMap<string, AnyStep>;
  readonly recipes: ReadonlyMap<string, AnyRecipe>;
  readonly flows: ReadonlyMap<string, AnyFlow>;
  readonly itemTypes: ReadonlyMap<string, AnyItemType>;
  readonly sources: ReadonlyMap<string, AnySource>;
  readonly limits: readonly AnyLimit[];
  readonly pools: readonly AnyPool[];

  // each plug-in's settings as its settings schema parsed them, by plug-in name
  readonly settings: ReadonlyMap<string, unknown>;
  readonly contracts: Contracts;
}

export type DuplicateOf =
  | 'plugin'
  | 'step'
  | 'recipe'
  | 'flow'
  | 'item-type'
  | 'source'
  | 'limit'
  | 'pool'
  | 'worker'
  | 'function'
  | 'process'
  | 'reporter'
  | 'event';

export type Fault =
  | { readonly kind: 'duplicate'; readonly of: DuplicateOf; readonly name: string }
  | {
      readonly kind: 'outcome-narrowed';
      readonly step: string;
      readonly outcome: string;
      readonly path: string;
    }
  | {
      readonly kind: 'outcome-field-required';
      readonly step: string;
      readonly outcome: string;
      readonly path: string;
    }
  | {
      readonly kind: 'receives-narrowed';
      readonly flow: string;
      readonly message: string;
      readonly path: string;
    }
  | {
      readonly kind: 'extension-narrowed';
      readonly step: string;
      readonly schema: 'input' | 'outcomes';
      readonly path: string;
    }
  | { readonly kind: 'reserved-field'; readonly itemType: string; readonly field: string }
  | { readonly kind: 'unknown-worker'; readonly recipe: string; readonly worker: string }
  | { readonly kind: 'unknown-function'; readonly recipe: string; readonly function: string }
  | { readonly kind: 'unknown-process'; readonly recipe: string; readonly process: string }
  | { readonly kind: 'recipe-refused'; readonly recipe: string; readonly reason: string }
  | { readonly kind: 'unknown-reporter'; readonly flow: string; readonly reporter: string }
  | { readonly kind: 'report-unbound'; readonly flow: string; readonly report: string }
  | {
      readonly kind: 'route-mismatch';
      readonly itemType: string;
      readonly flow: string;
      readonly path: string;
    }
  | {
      readonly kind: 'invalid-settings';
      readonly plugin: string;
      readonly issues: readonly string[];
    }
  | { readonly kind: 'no-pool'; readonly flow: string; readonly handle: string }
  | { readonly kind: 'imports-server-package'; readonly module: string }

  // `event` is null for a schedule, which nothing runs
  | { readonly kind: 'source-never-fires'; readonly source: string; readonly event: string | null };
