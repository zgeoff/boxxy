import type { Contracts, Fault, Filing, ItemBase, JsonSchema } from '@boxxy/kit';
import type { HistoryEntry } from '@boxxy/model';
import type {
  FlowFault,
  GoingEffect,
  ItemEvaluation,
  KeyReturns,
  OrderedRun,
  Result,
  Routed,
  RunPlace,
} from '../types.ts';

export interface Built {
  readonly bundle: Uint8Array;

  // the content hash of `bundle`
  readonly hash: string;
}

export interface VersionSource {
  // null for a draft
  readonly commit: string | null;

  // source files, path to bytes
  readonly files: ReadonlyMap<string, Uint8Array>;
}

export interface Version {
  // the content hash of the built bundle, plug-in code included, and `files`
  readonly hash: string;
  readonly manifest: DeploymentManifest;

  // each file a recipe's `deploymentFile()` settings name, a folder as each file under it: path to
  // text, read from the source at the put
  readonly files: ReadonlyMap<string, string>;

  // each path a recipe's `deploymentFile()` settings name, with the recipe that names it
  readonly deploymentFiles: readonly DeploymentFileRef[];
}

// What the server stores of a version to load it again after a restart: the built bundle, never the
// source, and the recipe files. Everything else a `Version` holds comes from checking the bundle
// again.
export interface SavedVersion {
  readonly hash: string;
  readonly bundle: Uint8Array;
  readonly files: ReadonlyMap<string, string>;
}

export type PutFault =
  | Fault
  | { readonly kind: 'build-failed'; readonly messages: readonly string[] }
  | { readonly kind: 'missing-deployment-file'; readonly recipe: string; readonly path: string }

  // every draft, until the server's host can deny an evaluator the network and the filesystem
  | { readonly kind: 'drafts-unavailable' };

export interface Versions {
  // Builds the source, loads the bundle in an evaluator, checks the deployment there, and keeps the
  // version. A commit that passes becomes the live version, whose contracts the next put checks
  // against.
  readonly put: (source: VersionSource) => Promise<Result<Version, readonly PutFault[]>>;

  // null when the server holds no version under the hash, such as a draft version after a restart
  readonly find: (hash: string) => Version | null;
}

export interface Evaluator {
  // looks up the item's type and flow in the version, and calls `evaluate` in that version's process
  readonly evaluate: (request: EvaluateRequest) => Promise<ItemEvaluation>;

  // parses a value with the version's schema
  readonly parse: (request: ParseRequest) => Promise<Result<unknown, readonly string[]>>;

  // calls the engine's `route` for the item in that version's process
  readonly route: (request: RouteRequest) => Promise<Result<Routed, FlowFault>>;

  // puts each run in the version's first pool that takes it, with that pool's `order` for it, in
  // the live version's process
  readonly order: (request: OrderRequest) => Promise<Result<readonly RunPlace[], FlowFault>>;

  // calls the source's `file` in that version's process, with the payload parsed by its event's
  // schema
  readonly fire: (request: FireRequest) => Promise<Result<readonly Filing[], FlowFault>>;
}

export interface FireRequest {
  // the version whose source runs
  readonly version: string;
  readonly source: string;

  // ISO 8601
  readonly at: string;

  // as the feed gave it
  readonly payload: unknown;

  // the key of each open item the source filed, oldest filing first
  readonly live: readonly string[];
}

export interface RouteRequest {
  // the version the item runs on
  readonly version: string;

  // `fields` as filed
  readonly item: ItemBase;

  // refuses a top-level field the item type's schema would drop: true for a caller's own new
  // filing, false for a copy and a child filing, so items and flows that ran before keep running
  readonly refuseUnknownFields: boolean;
}

export interface OrderRequest {
  // the live version, whose pools take every run
  readonly version: string;
  readonly runs: readonly OrderedRun[];
}

export interface EvaluateRequest {
  readonly version: string;

  // the flow the item was routed to at filing
  readonly flow: string;
  readonly item: ItemBase;
  readonly history: readonly HistoryEntry[];
  readonly going: readonly { readonly key: string; readonly effect: GoingEffect }[];
  readonly returned: Readonly<Record<string, KeyReturns>>;
}

export type ParseRequest =
  | {
      readonly version: string;
      readonly kind: 'settings';
      readonly recipe: string;
      readonly value: unknown;
    }
  | {
      readonly version: string;
      readonly kind: 'outcome';
      readonly step: string;
      readonly outcome: string;
      readonly value: unknown;
    }
  | {
      readonly version: string;
      readonly kind: 'fields';
      readonly itemType: string;

      // refused with an issue for each top-level key the item type's schema would drop
      readonly value: Readonly<Record<string, unknown>>;
    }
  | {
      readonly version: string;
      readonly kind: 'message';
      readonly flow: string;
      readonly message: string;
      readonly value: unknown;
    };

// The checked deployment as data. The flows and schemas stay in the evaluator.
export interface DeploymentManifest {
  readonly itemTypes: readonly {
    readonly name: string;

    // null for an item type with a route
    readonly flow: string | null;
    readonly fields: JsonSchema;
  }[];
  readonly recipes: readonly {
    readonly name: string;
    readonly step: string;
    readonly worker: string;

    // the function or process a `fn` or `proc` recipe runs; null for any other worker
    readonly runs: string | null;

    // true for a worker that can pick up the session of an earlier attempt
    readonly canContinue: boolean;
    readonly settings: unknown;
    readonly attempts: number;
    readonly returnedMax: number | null;
    readonly again: readonly string[];
    readonly timeoutMinutes: number | null;
  }[];

  // each report a flow sends, and each fact type it follows, with its reporters and the settings
  // of each binding, which the reporter parses
  readonly reporters: readonly {
    readonly flow: string;
    readonly report: string;
    readonly reporter: string;
    readonly settings: unknown;
  }[];
  readonly limits: readonly {
    readonly name: string;
    readonly max: number;
    readonly counts: ManifestMatch;
  }[];
  readonly pools: readonly { readonly name: string; readonly takes: ManifestMatch }[];

  // each source and the event it waits on
  readonly sources: readonly { readonly name: string; readonly event: string }[];

  // each plug-in's settings as its settings schema parsed them, by plug-in name
  readonly pluginSettings: Readonly<Record<string, unknown>>;
  readonly contracts: Contracts;

  // each step's outcome schemas in JSON Schema draft-07, by step and outcome, for a start's
  // `outcomes`
  readonly startOutcomes: Readonly<Record<string, Readonly<Record<string, JsonSchema>>>>;

  // each flow's message schemas in JSON Schema as a sender writes the value, by flow and message
  readonly messageInputSchemas: Readonly<Record<string, Readonly<Record<string, JsonSchema>>>>;
}

// a limit's or a pool's match, with each kit object named by its name
export interface ManifestMatch {
  readonly step?: readonly string[];
  readonly recipe?: readonly string[];
  readonly worker?: readonly string[];
  readonly type?: readonly string[];
  readonly version?: 'live' | 'draft';
  readonly item?: Readonly<Record<string, readonly (string | number | boolean)[]>>;
}

// the names of the workers, functions, processes and reporters the server install hosts, and of the
// events its feeds send
export interface Installed {
  readonly workers: readonly string[];
  readonly functions: readonly string[];
  readonly processes: readonly string[];
  readonly reporters: readonly string[];
  readonly events: readonly string[];
}

// Starts the evaluator for one version. Adapters: a child process on Bun, wired by the server; an
// in-process fake that calls `evaluate` directly, in the repo's tests.
export interface EvaluatorHost {
  readonly start: (load: EvaluatorLoad) => EvaluatorProcess;
}

export interface EvaluatorLoad {
  readonly bundle: Uint8Array;
  readonly installed: Installed;
}

export interface EvaluatorProcess {
  // After an evaluator passes its time limit and is killed, the next request starts another.
  readonly request: (request: EvaluatorRequest) => Promise<EvaluatorReply>;
  readonly stop: () => void;
}

export type EvaluatorRequest =
  | { readonly kind: 'check'; readonly live: Contracts | null }
  | { readonly kind: 'evaluate'; readonly request: EvaluateRequest }
  | { readonly kind: 'parse'; readonly request: ParseRequest }
  | { readonly kind: 'route'; readonly request: RouteRequest }
  | { readonly kind: 'order'; readonly request: OrderRequest }
  | { readonly kind: 'fire'; readonly request: FireRequest };

export type EvaluatorReply =
  | {
      readonly kind: 'checked';
      readonly manifest: DeploymentManifest;

      // each path a recipe's `deploymentFile()` settings name
      readonly deploymentFiles: readonly DeploymentFileRef[];
    }
  | { readonly kind: 'refused'; readonly faults: readonly Fault[] }
  | { readonly kind: 'evaluated'; readonly evaluation: ItemEvaluation }
  | { readonly kind: 'parsed'; readonly result: Result<unknown, readonly string[]> }
  | { readonly kind: 'routed'; readonly result: Result<Routed, FlowFault> }
  | { readonly kind: 'ordered'; readonly result: Result<readonly RunPlace[], FlowFault> }
  | { readonly kind: 'fired'; readonly result: Result<readonly Filing[], FlowFault> }

  // the bundle threw while it loaded, or gave no deployment
  | { readonly kind: 'load-failed'; readonly message: string }
  | { readonly kind: 'timed-out'; readonly limitMs: number };

export interface DeploymentFileRef {
  readonly recipe: string;
  readonly path: string;
}
