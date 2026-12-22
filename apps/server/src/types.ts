import type { PublicDoor } from '@boxxy/auth-oauth';
import type { Effect, ProcedureName } from '@boxxy/contract';
import type { DispatchStore } from '@boxxy/dispatch';
import type { EvaluatorLimits, SubprocessHostOptions } from '@boxxy/evaluator-subprocess';
import type { JudgedRecipe, Plugin } from '@boxxy/kit';
import type { Feed, FunctionBody, ProcessBody, ReporterPort } from '@boxxy/kit/server';
import type { Bundler, FactSink, WorkerPort } from '@boxxy/model';
import type { AuthInfo } from '@modelcontextprotocol/server';
import type { RouterClient } from '@orpc/server';
import type { ServedRouter } from './calls/build-served-router.ts';

// the server's configuration, which the server install parses at start-up
export interface ServerConfig {
  readonly hostname: string;

  // 0 takes a free port
  readonly port: number;

  // `accepted` once the evaluator command prefix denies each evaluator the network and the host's
  // files; the server adds no sandbox itself. Left out, the server refuses every draft.
  readonly drafts?: 'refused' | 'accepted';

  // Wraps the command that runs each evaluator, such as in a `bwrap` sandbox. Left out, the server
  // runs each evaluator directly.
  readonly evaluatorCommandPrefix?: SubprocessHostOptions['commandPrefix'];
}

// What the server reads of the public door: its admin, and its check of the tokens it issued.
export type AuthDoor = Pick<PublicDoor, 'admin' | 'verifyToken'>;

export interface ServerParts {
  readonly config: ServerConfig;

  // dispatch owns the tables
  readonly store: DispatchStore;
  readonly bundler: Bundler;

  // at least one; each call runs through them in this order
  readonly middleware: readonly Middleware[];
  readonly plugins: readonly ServerPlugin[];

  // The public door, whose admin serves the owner's `auth.*` procedures and whose token check
  // refuses them to a token the door issued. Left out, each of them answers `auth_not_configured`.
  readonly authDoor?: AuthDoor;

  // for a local install whose tests can't wait on the usual rests between passes
  readonly loopIntervals?: Readonly<{ dispatchMs: number; sendMs: number }>;

  // for a local install whose tests run on a loaded host, where a cold evaluator can pass the usual
  // limits; left out, the server keeps them
  readonly evaluatorLimits?: EvaluatorLimits;

  // for a local install whose tests reach the draft limit with a few drafts; left out, the server
  // keeps the usual limit
  readonly maxDrafts?: number;
}

// What a plug-in's `/server` entry returns. The kit's `Plugin` is what a deployment imports.
export interface ServerPlugin {
  // the declaration: its workers, functions, processes, reporters and their steps
  readonly plugin: Plugin;

  // one per worker name the declaration holds
  readonly hosts: Readonly<Record<string, WorkerPort>>;

  // one per function name the declaration holds; the `fn` worker runs them
  readonly functions: Readonly<Record<string, FunctionBody>>;

  // one per process name the server runs, whichever plug-in declares it; this plug-in's `proc`
  // worker runs them, and the server counts none from a plug-in that hosts no `proc`
  readonly processes?: Readonly<Record<string, ProcessBody>>;

  // one per reporter name the declaration holds
  readonly reporters?: Readonly<Record<string, ReporterPort>>;

  // one per event name the declaration holds; the server starts each once it serves, and stops each
  // before anything else
  readonly feeds?: Readonly<Record<string, Feed>>;

  // the record's sinks; the sender keeps one cursor per sink name
  readonly sinks?: readonly FactSink[];

  // Called for each recipe that names one of this plug-in's workers, functions or processes when a
  // version is put. A reason fails the put with the kit's `recipe-refused` fault.
  readonly refuseRecipe?: (recipe: JudgedRecipe) => string | null;

  // Called once the try's item ends. It removes what the plug-in's workers wrote for the try, and a
  // second call for one try changes nothing. A throw makes the server call it again on a later pass.
  readonly endTry?: (tryID: string) => Promise<void>;
}

export interface RunningServer {
  readonly url: string;

  // Serves one MCP request whose bearer token verified, with a tool for each procedure the server
  // serves. Pass it as the public door's `serveMCP`: each tool call runs through the middleware
  // chain with the MCP request's own `Authorization` header.
  readonly serveMCP: (request: Request, authInfo: AuthInfo) => Promise<Response>;

  // stops serving and sending, waits for the work in flight, and stops every evaluator
  readonly stop: () => Promise<void>;
}

export type Middleware = (call: Call, next: () => Promise<Answer>) => Promise<Answer>;

export interface Call {
  readonly name: ProcedureName;
  readonly effect: Effect;
  readonly target: CallTarget;

  // already parsed by the contract
  readonly input: unknown;

  // the HTTP request, headers included, for authentication
  readonly request: Request;

  // Unset until an authentication middleware sets it. It becomes `by` on every fact the call
  // writes.
  caller?: string;

  // Makes calls to this server that run through the whole chain themselves, as this call's caller.
  readonly boxxy: Client;

  // the same, as the caller named
  readonly as: (caller: string) => Client;
}

export interface CallTarget {
  // the item's key
  readonly item?: string;
  readonly itemType?: string;

  // the run's key
  readonly run?: string;
}

export type Answer =
  | { readonly kind: 'ok'; readonly value: unknown }

  // a declared error
  | { readonly kind: 'error'; readonly code: string; readonly message: string }
  | { readonly kind: 'refused'; readonly reason: string };

// the procedures the server serves, as a typed client
export type Client = RouterClient<ServedRouter>;

// what the server knows of a call before the middleware runs
export interface CallContext {
  readonly request: Request;

  // set for a call made through `call.boxxy` or `call.as`
  readonly caller: string | null;

  // 0 for a call from outside the server, and 1 more for each call made through a client
  readonly depth: number;
}
