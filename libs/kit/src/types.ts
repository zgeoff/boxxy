import type { z } from 'zod';

export type OutcomeSchemas = Readonly<Record<string, z.ZodObject>>;

export interface Step<
  Name extends string,
  InputSchema extends z.ZodObject,
  Outcomes extends OutcomeSchemas,
> {
  // unique in a deployment
  readonly name: Name;
  readonly input: InputSchema;

  // add-only once a version with it is live
  readonly outcomes: Outcomes;

  // one value per outcome, for tests and for the explorer
  readonly examples?: { readonly [O in keyof Outcomes]?: z.input<Outcomes[O]> };
}

export type AnyStep = Step<string, z.ZodObject, OutcomeSchemas>;

// what a flow gets back from a run of the step
export type StepResult<S extends AnyStep> = {
  [O in keyof S['outcomes']]: { readonly outcome: O; readonly value: z.output<S['outcomes'][O]> };
}[keyof S['outcomes']];

export type Effects = 'read' | 'write';

export interface Worker<Name extends string, SettingsSchema extends z.ZodObject> {
  readonly name: Name;
  readonly settings: SettingsSchema;

  // continue: a run can pick up the session of an earlier run of the same step
  readonly can?: { readonly continue?: boolean };

  // `write` when left out; `read` marks a worker that changes nothing outside boxxy
  readonly effects?: Effects;
}

export type AnyWorker = Worker<string, z.ZodObject>;

export interface FunctionHandle<S extends AnyStep, SettingsSchema extends z.ZodObject> {
  // unique among the server's functions
  readonly name: string;

  // the one step this function serves
  readonly step: S;

  // what a recipe sets
  readonly settings: SettingsSchema;

  // `write` when left out
  readonly effects?: Effects;
}

export type AnyFunctionHandle = FunctionHandle<AnyStep, z.ZodObject>;

export interface ProcessHandle<S extends AnyStep, SettingsSchema extends z.ZodObject> {
  // unique among the server's processes
  readonly name: string;

  // the one step this process serves
  readonly step: S;

  // what a recipe sets
  readonly settings: SettingsSchema;

  // `write` when left out
  readonly effects?: Effects;
}

export type AnyProcessHandle = ProcessHandle<AnyStep, z.ZodObject>;

// The generic worker that runs every function. The recipe's stored version names the function
// beside the worker's name.
export interface FunctionWorker<
  S extends AnyStep,
  SettingsSchema extends z.ZodObject,
> extends Worker<'fn', SettingsSchema> {
  readonly can: { readonly continue: false };
  readonly effects: Effects;
  readonly function: string;
  readonly step: S;
}

// The generic worker that runs every process. The recipe's stored version names the process beside
// the worker's name.
export interface ProcessWorker<
  S extends AnyStep,
  SettingsSchema extends z.ZodObject,
> extends Worker<'proc', SettingsSchema> {
  readonly can: { readonly continue: false };
  readonly effects: Effects;
  readonly process: string;
  readonly step: S;
}

// A plain `keyof` would make a recipe of one step unfit where any recipe is asked for.
type OutcomeName<S extends AnyStep> = S extends AnyStep ? keyof S['outcomes'] : never;

export interface Recipe<S extends AnyStep, W extends AnyWorker> {
  // unique in a deployment; a changed recipe takes a new name
  readonly name: string;
  readonly step: S;
  readonly worker: W;
  readonly settings: z.input<W['settings']>;

  // The most attempts under one key that end with no kept result: failed, timed out, or ended with
  // an outcome in `again`. A person's retry of the key allows this many again.
  readonly attempts: number;

  // The most returns under one key: a full host, a usage limit or a lost attempt. Default 10. A
  // person's retry of the key allows this many again.
  readonly returnedMax?: number;
  readonly again?: readonly OutcomeName<S>[];

  // null for no time limit
  readonly timeoutMinutes: number | null;
}

export type AnyRecipe = Recipe<AnyStep, AnyWorker>;

// Stand-ins for the declarations a later part of the kit defines. Each holds only the name every
// declaration has.
interface AnyReporter {
  readonly name: string;
}

interface AnyFlow {
  readonly name: string;
}

interface AnyItemType {
  readonly name: string;
}

interface AnySource {
  readonly name: string;
}

export interface Plugin {
  readonly name: string;
  readonly steps?: readonly AnyStep[];
  readonly workers?: readonly AnyWorker[];
  readonly functions?: readonly AnyFunctionHandle[];
  readonly processes?: readonly AnyProcessHandle[];
  readonly reporters?: readonly AnyReporter[];
  readonly recipes?: readonly AnyRecipe[];
  readonly flows?: readonly AnyFlow[];
  readonly itemTypes?: readonly AnyItemType[];
  readonly sources?: readonly AnySource[];

  // the schema of the settings a deployment gives this plug-in
  readonly settings?: z.ZodType;
}

// The kit objects that serve one step: the step itself, a recipe, a function and a process.
type ServesStep = AnyStep | { readonly step: AnyStep };

type StepOf<T extends ServesStep> = T extends { readonly step: infer S extends AnyStep } ? S : T;

// a step's input, as the step's schema parses it
export type Input<T extends ServesStep> = z.output<StepOf<T>['input']>;

// a step's outcome union: each outcome's name with its value
export type Outcome<T extends ServesStep> = StepResult<StepOf<T>>;

// a recipe's, a worker's, a function's or a process's settings, as the settings schema parses them
export type Settings<T extends AnyRecipe | { readonly settings: z.ZodObject }> = T extends AnyRecipe
  ? z.output<T['worker']['settings']>
  : T extends { readonly settings: infer Schema extends z.ZodObject }
    ? z.output<Schema>
    : never;
