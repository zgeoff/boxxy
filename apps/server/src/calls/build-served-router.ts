import { contract } from '@boxxy/contract';
import type { ProcedureName } from '@boxxy/contract';
import type { DispatchStore } from '@boxxy/dispatch';
import type { Versions } from '@boxxy/engine';
import { createRouterClient, implement } from '@orpc/server';
import type { AnyORPCError } from '@orpc/server';
import type { Clock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import type { CallContext, Client, Middleware } from '../types.ts';
import { formatPutRefusal } from './format-put-refusal.ts';
import { runCall } from './run-call.ts';
import { writeCallRefused } from './write-call-refused.ts';

export interface ServedRouterDependencies {
  readonly versions: Versions;
  readonly middleware: readonly Middleware[];
  readonly store: DispatchStore;
  readonly clock: Clock;
}

interface RefusalOptions {
  readonly message: string;
}

interface Served<Output> {
  readonly name: ProcedureName;
  readonly input: unknown;
  readonly context: CallContext;
  readonly answer: () => Promise<Output>;

  // the contract's `call_refused` for this procedure
  readonly refuse: (options: RefusalOptions) => AnyORPCError;
}

// The procedures the server serves, each behind the middleware chain. The server serves no other
// procedure of the contract yet.
export function buildServedRouter(dependencies: ServedRouterDependencies) {
  const implementer = implement(contract).$context<CallContext>();

  // the hash of the version the last passing put made live
  let live: string | null = null;

  const serve = async <Output>(served: Served<Output>): Promise<Output> => {
    const end = await runCall({
      name: served.name,
      input: served.input,
      context: served.context,
      middleware: dependencies.middleware,
      makeClient,
      answer: served.answer,
    });

    if (end.kind === 'refused') {
      await writeCallRefused({
        store: dependencies.store,
        clock: dependencies.clock,
        version: live ?? '',
        refused: { name: served.name, caller: end.caller, target: end.target, reason: end.reason },
      });

      throw served.refuse({ message: end.reason });
    }

    return match(end)
      .with({ kind: 'ok' }, (ok) => ok.value)
      .with({ kind: 'error' }, (failed) => {
        throw failed.error;
      })
      .exhaustive();
  };

  const router = {
    versions: {
      put: implementer.versions.put.handler((options) =>
        serve({
          name: 'versions.put',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: async () => {
            const put = await dependencies.versions.put({
              commit: options.input.commit,
              files: toSourceFiles(options.input.files),
            });

            if (!put.ok) {
              throw options.errors.version_refused({
                message: formatPutRefusal('commit', put.failure),
              });
            }

            live = put.value.hash;

            return { hash: put.value.hash, manifest: { ...put.value.manifest } };
          },
        }),
      ),
    },

    draft: {
      put: implementer.draft.put.handler((options) =>
        serve({
          name: 'draft.put',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: async () => {
            const put = await dependencies.versions.put({
              commit: null,
              files: toSourceFiles(options.input.files),
            });

            invariant(!put.ok, 'the versions module loads no draft');
            throw options.errors.draft_refused({ message: formatPutRefusal('draft', put.failure) });
          },
        }),
      ),
    },
  };

  const makeClient = (context: CallContext): Client => createRouterClient(router, { context });

  return router;
}

export type ServedRouter = ReturnType<typeof buildServedRouter>;

function toSourceFiles(files: Readonly<Record<string, string>>): ReadonlyMap<string, Uint8Array> {
  const encoder = new TextEncoder();

  return new Map(Object.entries(files).map(([path, text]) => [path, encoder.encode(text)]));
}
