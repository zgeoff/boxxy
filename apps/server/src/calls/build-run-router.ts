import { cancelRun, retryRun } from '@boxxy/dispatch';
import { match } from 'ts-pattern';
import type { ServedImplementer } from './build-served-implementer.ts';
import { getCallVersion } from './get-call-version.ts';
import type { CallDependencies, Serve } from './types.ts';

// a person's retry and cancel of a run, each behind the middleware chain
export function buildRunRouter(
  implementer: ServedImplementer,
  serve: Serve,
  dependencies: CallDependencies,
) {
  // The live version's hash, which each item fact names. Before the first put the call fails, so no
  // fact names a version that no put can load.
  const getLiveHash = (): string => getCallVersion(dependencies, { kind: 'live' }).hash;

  return {
    retry: implementer.run.retry.handler((options) =>
      serve({
        name: 'run.retry',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async (caller) => {
          const retried = await retryRun({
            store: dependencies.store,
            item: options.input.item,
            key: options.input.key,
            by: caller,
            live: getLiveHash(),
            now: dependencies.clock.now(),
          });

          return match(retried)
            .with({ kind: 'retried' }, () => ({ ...options.input }))
            .with({ kind: 'not-found' }, () => {
              throw options.errors.item_not_found();
            })
            .with({ kind: 'ended' }, () => {
              throw options.errors.item_ended();
            })
            .with({ kind: 'run-not-found' }, () => {
              throw options.errors.run_not_found();
            })
            .with({ kind: 'not-used-up' }, () => {
              throw options.errors.key_not_used_up();
            })
            .exhaustive();
        },
      }),
    ),

    cancel: implementer.run.cancel.handler((options) =>
      serve({
        name: 'run.cancel',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async () => {
          const cancelled = await cancelRun({
            store: dependencies.store,
            item: options.input.item,
            key: options.input.key,
            live: getLiveHash(),
            now: dependencies.clock.now(),
          });

          return match(cancelled)
            .with({ kind: 'cancelled' }, () => ({ ...options.input }))
            .with({ kind: 'not-found' }, () => {
              throw options.errors.item_not_found();
            })
            .with({ kind: 'ended' }, () => {
              throw options.errors.item_ended();
            })
            .with({ kind: 'run-not-found' }, () => {
              throw options.errors.run_not_found();
            })
            .exhaustive();
        },
      }),
    ),
  };
}
