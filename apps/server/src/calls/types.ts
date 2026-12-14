import type { AuthAdmin } from '@boxxy/auth-oauth';
import type { ProcedureName } from '@boxxy/contract';
import type { DispatchStore } from '@boxxy/dispatch';
import type { Evaluator, Versions } from '@boxxy/engine';
import type { AnyORPCError } from '@orpc/server';
import type { Clock } from '@zgeoff/std';
import type { Drafts } from '../drafts/create-drafts.ts';
import type { TryEnds } from '../tries/create-try-ends.ts';
import type { CallContext } from '../types.ts';
import type { LiveVersion } from '../versions/create-live-version.ts';

export interface CallDependencies {
  readonly versions: Versions & Evaluator;
  readonly live: LiveVersion;
  readonly store: DispatchStore;
  readonly clock: Clock;
  readonly drafts: Drafts;

  // the public door's admin; null when the server runs without a public door
  readonly authAdmin: AuthAdmin | null;

  // the tries the server ends once their items end
  readonly tries: Pick<TryEnds, 'add'>;
}

interface RefusalOptions {
  readonly message: string;
}

interface Served<Output> {
  readonly name: ProcedureName;
  readonly input: unknown;
  readonly context: CallContext;

  // the procedure's own work, as the caller a middleware named
  readonly answer: (caller: string) => Promise<Output>;

  // the contract's `call_refused` for this procedure
  readonly refuse: (options: RefusalOptions) => AnyORPCError;
}

// Runs a call through the middleware chain, and records a refusal.
export type Serve = <Output>(served: Served<Output>) => Promise<Output>;
