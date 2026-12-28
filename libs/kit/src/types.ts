import type { ItemEnded, ItemHeld } from '@boxxy/model';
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

  // continue: an attempt can pick up the session of an earlier run of the same step, or of its own
  // run's attempt that the worker took back with `not-now`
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

  // The most attempts under one key that the worker loses. Default 10. A person's retry of the key
  // allows this many again. A worker's `not-now` never counts, however often it answers it.
  readonly returnedMax?: number;
  readonly again?: readonly OutcomeName<S>[];

  // null for no time limit
  readonly timeoutMinutes: number | null;
}

export type AnyRecipe = Recipe<AnyStep, AnyWorker>;

export interface Reporter<Name extends string, SettingsSchema extends z.ZodObject> {
  readonly name: Name;
  readonly settings: SettingsSchema;
}

export type AnyReporter = Reporter<string, z.ZodObject>;

export interface ReporterBinding {
  readonly via: AnyReporter;

  // parsed by the reporter's settings schema
  readonly settings: unknown;
}

export interface Filing {
  // a filing under a key the store holds files nothing
  readonly key: string;

  // the item type's name
  readonly type: string;
  readonly title: string;
  readonly body?: string;

  // parsed by the item type's schema
  readonly fields: Readonly<Record<string, unknown>>;
}

export interface FlowItem<Fields> {
  readonly key: string;

  // the item type's name
  readonly type: string;
  readonly title: string;
  readonly body: string;

  // parsed by the flow's input; fields it doesn't declare are dropped
  readonly fields: Fields;
}

// an item as the store holds it, with the fields its item type's schema parsed at filing
export type ItemBase = FlowItem<object>;

export interface StartOptions {
  // the key of an earlier run of the same step whose session this run picks up
  readonly continues?: string | null;

  // added to the field bag that limits and pools match on
  readonly fields?: Readonly<Record<string, string>>;
}

// A run or a filed item, as a flow holds it. Awaiting it never rejects: it resolves with the
// result, or stays pending for the rest of the evaluation.
export interface Run<Result> extends PromiseLike<Result> {
  readonly key: string;

  // undefined when the history holds no result
  readonly get: () => Result | undefined;

  // none: no kept result and no attempt going, with attempts left. going: an attempt is claimed, or
  // the filed item is open. used-up: its attempts are spent. A filed item is never `used-up`.
  readonly state: () => 'none' | 'going' | 'done' | 'used-up' | 'cancelled';

  // For a run, records a cancel. For a filed item, changes nothing: the item is its own work.
  readonly cancel: () => void;
}

export interface StepHandle<S extends AnyStep> {
  readonly start: (
    key: string,
    input: z.input<S['input']>,
    options?: StartOptions,
  ) => Run<StepResult<S>>;
}

// what a filed item's handle resolves with
export interface ItemEnd {
  readonly reason: string;
  readonly value: unknown;
}

// The `{}` is meant: a flow with no reports has a type with no keys, and every other way to write
// one fails another type rule
// oxlint-disable-next-line typescript/no-generated-empty-object-type
export type NoKeys = Record<never, never>;

export type ReportSchemas = Readonly<Record<string, z.ZodObject>>;

// An object, or a union of objects: a flow that takes one message in several shapes declares a
// `z.discriminatedUnion` and narrows on the discriminator after `next`.
export type MessageSchema =
  | z.ZodObject
  | z.ZodDiscriminatedUnion<readonly z.ZodObject[]>
  | z.ZodUnion<readonly z.ZodObject[]>;

export type MessageSchemas = Readonly<Record<string, MessageSchema>>;

interface ReceivedMessage<Schema extends MessageSchema> {
  readonly value: z.output<Schema>;

  // the caller that the server install's middleware named for the call that sent the message
  readonly by: string;
}

export interface FlowTools<Reports extends ReportSchemas, Messages extends MessageSchemas> {
  readonly items: {
    // `type` is an item type's name: a flow in a plug-in can't import the deployment's item types
    readonly file: (
      type: string,
      key: string,
      filing: Omit<Filing, 'key' | 'type'>,
    ) => Run<ItemEnd>;
  };
  readonly reports: {
    readonly [R in keyof Reports]: {
      readonly send: (key: string, value: z.input<Reports[R]>) => void;
    };
  };
  readonly messages: {
    // The nth call in one evaluation resolves with the nth message of that name in the history, and
    // stays pending while the history holds fewer.
    readonly next: <M extends keyof Messages>(name: M) => Promise<ReceivedMessage<Messages[M]>>;
  };
}

// A hold's `retry` names the key a person may retry once they fix the cause, such as a merge that a
// setting refused.
export type Verdict =
  | { readonly kind: 'hold'; readonly reason: string; readonly retry?: string }
  | { readonly kind: 'end'; readonly reason: string; readonly value?: unknown };

// boxxy's own facts about a flow's items, by fact type, to the reporters that follow them
export type FactBindings = Readonly<
  Partial<Record<ItemHeld['type'] | ItemEnded['type'], readonly ReporterBinding[]>>
>;

export type StepSchemas = Readonly<Record<string, AnyStep>>;

export type StepHandles<Steps extends StepSchemas> = {
  readonly [K in keyof Steps]: StepHandle<Steps[K]>;
};

// A flow as data. `in`: a flow that needs fewer fields can stand where one that needs more is
// asked for, so a route may return any flow whose input the item type's fields satisfy.
export interface Flow<
  in Fields,
  out Reports extends ReportSchemas = ReportSchemas,
  out Messages extends MessageSchemas = MessageSchemas,
  out Steps extends StepSchemas = StepSchemas,
> {
  readonly name: string;
  readonly input: z.ZodObject;
  readonly steps: Steps;
  readonly recipes: Readonly<Record<string, AnyRecipe>>;
  readonly reports?: Reports | undefined;
  readonly receives?: Messages | undefined;
  readonly reporters?: Readonly<Record<string, ReporterBinding>> | undefined;
  readonly facts?: FactBindings | undefined;

  // Each flow's handles and tools have their own types, keyed by its own steps, reports and
  // messages, so no one type of the two arguments fits every flow.
  readonly run: (
    item: FlowItem<Fields>,
    steps: never,
    tools: never,
  ) => Promise<Verdict | void> | Verdict | void;
}

export type AnyFlow = Flow<never>;

export interface RouteView<Fields> {
  readonly key: string;
  readonly title: string;

  // parsed by the item type's schema
  readonly fields: Fields;
}

interface ItemTypeBase<Name extends string, Schema extends z.ZodObject> {
  // kept as a literal, so `Item` carries it as `type`
  readonly name: Name;

  // the item's fields
  readonly schema: Schema;
}

// A constant `flow`, or a `route` that picks one. A route is pure, like a flow.
export type ItemType<Name extends string, Schema extends z.ZodObject> = ItemTypeBase<Name, Schema> &
  (
    | { readonly flow: Flow<z.output<Schema>>; readonly route?: never }
    | {
        readonly route: (item: RouteView<z.output<Schema>>) => Flow<z.output<Schema>>;
        readonly flow?: never;
      }
  );

export type AnyItemType = ItemTypeBase<string, z.ZodObject> &
  (
    | { readonly flow: AnyFlow; readonly route?: never }
    | { readonly route: (item: RouteView<never>) => AnyFlow; readonly flow?: never }
  );

export interface ScheduleTrigger {
  readonly kind: 'schedule';
  readonly cron: string;
  readonly timezone: string;
}

export interface EventTrigger<Payload extends z.ZodType> {
  readonly kind: 'event';
  readonly name: string;
  readonly payload: Payload;
}

export type SourceTrigger = ScheduleTrigger | EventTrigger<z.ZodType>;

export type AnyEvent = EventTrigger<z.ZodType>;

// `at` is the firing time as an ISO 8601 string, as the record writes each time, so a source can
// key and title its filings by it. `live` holds the key of each open item that this source filed,
// oldest filing first.
export type Fired<Trigger extends SourceTrigger> =
  Trigger extends EventTrigger<infer Payload>
    ? {
        readonly at: string;
        readonly live: readonly string[];
        readonly payload: z.output<Payload>;
      }
    : { readonly at: string; readonly live: readonly string[] };

export interface Source<Trigger extends SourceTrigger> {
  readonly name: string;
  readonly on: Trigger;

  // pure: the firing time is an argument
  readonly file: (fired: Fired<Trigger>) => readonly Filing[];
}

// `never`: no one firing fits every source's trigger
export interface AnySource {
  readonly name: string;
  readonly on: SourceTrigger;
  readonly file: (fired: never) => readonly Filing[];
}

type OneOrMany<T> = T | readonly T[];

type ItemFieldValue = string | number | boolean;

// Each key is a list of matches any member.
export interface Match {
  readonly step?: OneOrMany<AnyStep>;
  readonly recipe?: OneOrMany<AnyRecipe>;
  readonly worker?: OneOrMany<AnyWorker>;
  readonly type?: OneOrMany<AnyItemType>;
  readonly version?: 'live' | 'draft';
  readonly item?: Readonly<Record<string, OneOrMany<ItemFieldValue>>>;
}

type AdmittedItemType<M> = M extends { readonly type: infer T }
  ? T extends readonly (infer Member)[]
    ? Member
    : T
  : never;

type FieldsOf<M> = [AdmittedItemType<M>] extends [never]
  ? Readonly<Record<string, unknown>>
  : AdmittedItemType<M> extends infer T extends AnyItemType
    ? z.output<T['schema']>
    : never;

// The fields of the item types a match admits. A match that names no item type admits every one.
export type ItemFieldsOf<M extends Match> = FieldsOf<M>;

type FieldNameOf<M> =
  FieldsOf<M> extends infer Fields ? (Fields extends unknown ? keyof Fields : never) : never;

type FilterKeyOf<M> = M extends { readonly item?: infer Filter }
  ? keyof NonNullable<Filter>
  : never;

// a match typed as the whole `Match`, or one that names an item type typed as any item type
type HasLostFieldNames<M> =
  string extends FilterKeyOf<M>
    ? true
    : [AdmittedItemType<M>] extends [never]
      ? false
      : string extends FieldNameOf<M>
        ? true
        : false;

// An `item` match on a field that none of the admitted item types declares asks for a value that
// no match fills. A match that has lost its item types' field names can't take an `item` match at
// all.
export type MatchCheck<M extends Match> =
  HasLostFieldNames<M> extends true
    ? { readonly item?: never }
    : M extends { readonly item: infer Filter }
      ? {
          readonly item: {
            readonly [K in keyof Filter]: K extends FieldNameOf<M> ? Filter[K] : never;
          };
        }
      : unknown;

export interface Limit<M extends Match> {
  readonly name: string;

  // the most matching runs that hold a seat at once
  readonly max: number;
  readonly counts: M;
}

export type AnyLimit = Limit<Match>;

export interface RunView<M extends Match> {
  readonly item: ItemFieldsOf<M>;
  readonly step: string;
  readonly recipe: string;

  // ms since the epoch: when the key was first wanted since its latest retry
  readonly wantedAt: number;

  // ms since the epoch: when the item was filed, for an oldest-first order
  readonly filedAt: number;
}

// ascending, element by element; null sorts last
export type SortKey = readonly (string | number | boolean | null)[];

export interface Pool<M extends Match> {
  readonly name: string;
  readonly takes: M;

  // pure, like a flow
  readonly order: (run: RunView<M>) => SortKey;
}

export interface AnyPool {
  readonly name: string;
  readonly takes: Match;
  readonly order: (run: never) => SortKey;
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

  // the events its server part feeds
  readonly events?: readonly AnyEvent[];

  // the schema of the settings a deployment gives this plug-in
  readonly settings?: z.ZodType;
}

// The deployment's parts go beside its plug-ins' parts.
export interface Deployment extends Omit<
  Plugin,
  'workers' | 'functions' | 'processes' | 'reporters' | 'settings'
> {
  readonly plugins: readonly Plugin[];
  readonly limits: readonly AnyLimit[];
  readonly pools: readonly AnyPool[];

  // literal values, by plug-in name
  readonly settings?: Readonly<Record<string, unknown>>;
}

// The kit objects that serve one step: the step itself, a recipe, a function and a process.
type ServesStep = AnyStep | { readonly step: AnyStep };

type StepOf<T extends ServesStep> = T extends { readonly step: infer S extends AnyStep } ? S : T;

// a flow's input, or a step's, as its schema parses it
export type Input<T extends ServesStep | AnyFlow> =
  T extends Flow<infer Fields>
    ? Fields
    : T extends ServesStep
      ? z.output<StepOf<T>['input']>
      : never;

// a step's outcome union: each outcome's name with its value
export type Outcome<T extends ServesStep> = StepResult<StepOf<T>>;

// a recipe's, a worker's, a function's or a process's settings, as the settings schema parses them
export type Settings<T extends AnyRecipe | { readonly settings: z.ZodObject }> = T extends AnyRecipe
  ? z.output<T['worker']['settings']>
  : T extends { readonly settings: infer Schema extends z.ZodObject }
    ? z.output<Schema>
    : never;

// an item of an item type, with the fields its schema parses
export interface Item<T extends AnyItemType> {
  readonly key: string;
  readonly type: T['name'];
  readonly title: string;
  readonly body: string;
  readonly fields: z.output<T['schema']>;
}

// the value of a message a flow receives, as its schema parses it
export type Message<F extends AnyFlow, Name extends keyof NonNullable<F['receives']>> = z.output<
  NonNullable<F['receives']>[Name]
>;

// the value of a report a flow sends, as its schema parses it
export type Report<F extends AnyFlow, Name extends keyof NonNullable<F['reports']>> = z.output<
  NonNullable<F['reports']>[Name]
>;
