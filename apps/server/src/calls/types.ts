import type { ProcedureName } from '@boxxy/contract';
import type { DispatchStore } from '@boxxy/dispatch';
import type { Evaluator, Versions } from '@boxxy/engine';
import type { AnyORPCError } from '@orpc/server';
import type { Clock } from '@zgeoff/std';
import type { Drafts } from '../drafts/create-drafts.ts';
import type { TryEnds } from '../tries/create-try-ends.ts';
import type { AuthDoor, CallContext } from '../types.ts';
import type { LiveVersion } from '../versions/create-live-version.ts';
import type { AwaitingFeed } from '../watch/create-awaiting-feed.ts';
import type { EndedFeed } from '../watch/create-ended-feed.ts';

export interface CallDependencies {
  readonly versions: Versions & Evaluator;
  readonly live: LiveVersion;
  readonly store: DispatchStore;
  readonly clock: Clock;
  readonly drafts: Drafts;

  // the public door's admin and token check; null when the server runs without a public door
  readonly authDoor: AuthDoor | null;

  // the tries the server ends once their items end
  readonly tries: Pick<TryEnds, 'add'>;

  // the watches of the items that await a message
  readonly awaiting: Pick<AwaitingFeed, 'createWatch'>;

  // the watches of the items that end
  readonly ended: Pick<EndedFeed, 'createWatch'>;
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
