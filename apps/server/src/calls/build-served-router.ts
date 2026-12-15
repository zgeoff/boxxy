import { createRouterClient } from '@orpc/server';
import { match } from 'ts-pattern';
import type { CallContext, Client, Middleware } from '../types.ts';
import { buildAuthRouter } from './build-auth-router.ts';
import { buildItemRouter } from './build-item-router.ts';
import { buildLoopRouter } from './build-loop-router.ts';
import { buildRunRouter } from './build-run-router.ts';
import { buildServedImplementer } from './build-served-implementer.ts';
import { runCall } from './run-call.ts';
import type { CallDependencies, Serve } from './types.ts';
import { writeCallRefused } from './write-call-refused.ts';

export interface ServedRouterDependencies extends CallDependencies {
  readonly middleware: readonly Middleware[];
}

// Every procedure of the contract that the server serves, each behind the middleware chain: all but
// the local-only `build` and `check`.
export function buildServedRouter(dependencies: ServedRouterDependencies) {
  const implementer = buildServedImplementer();

  const serve: Serve = async (served) => {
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
        version: dependencies.live.find()?.hash ?? '',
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
    ...buildLoopRouter(implementer, serve, dependencies),
    auth: buildAuthRouter(implementer, serve, dependencies),
    item: buildItemRouter(implementer, serve, dependencies),
    run: buildRunRouter(implementer, serve, dependencies),
  };

  const makeClient = (context: CallContext): Client => createRouterClient(router, { context });

  return router;
}

export type ServedRouter = ReturnType<typeof buildServedRouter>;
