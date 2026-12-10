import invariant from 'tiny-invariant';
import type { ServedImplementer } from './build-served-implementer.ts';
import { formatPutRefusal } from './format-put-refusal.ts';
import type { CallDependencies, Serve } from './types.ts';

// No host yet denies an evaluator the network and the filesystem, so the server loads no code that
// nobody reviewed: no draft, and no working tree for a plan.
const unreviewedRefusal = 'until its host denies an evaluator the network and the filesystem';

// the calls of the deployment loop and the versions put, each behind the middleware chain
export function buildLoopRouter(
  implementer: ServedImplementer,
  serve: Serve,
  dependencies: CallDependencies,
) {
  return {
    history: {
      pull: implementer.history.pull.handler((options) =>
        serve({
          name: 'history.pull',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: async () => {
            const pulled = await dependencies.store.withTransaction(async (transaction) => {
              const item = await transaction.readItem(options.input.item);

              return item === null
                ? null
                : { item, history: await transaction.readHistory(item.key) };
            });

            if (pulled === null) {
              throw options.errors.item_not_found();
            }

            return {
              item: {
                key: pulled.item.key,
                type: pulled.item.type,
                title: pulled.item.title,
                body: pulled.item.body ?? '',
                fields: { ...pulled.item.fields },
              },
              entries: [...pulled.history],
            };
          },
        }),
      ),
    },

    deployment: {
      plan: implementer.deployment.plan.handler((options) =>
        serve({
          name: 'deployment.plan',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: () => {
            throw options.errors.build_failed({
              message: `The server plans no working tree ${unreviewedRefusal}.`,
              data: { next: 'boxxy item list' },
            });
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

      // the server keeps no draft, so every caller has none
      list: implementer.draft.list.handler((options) =>
        serve({
          name: 'draft.list',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: () => Promise.resolve({ drafts: [] }),
        }),
      ),
    },

    try: {
      file: implementer.try.file.handler((options) =>
        serve({
          name: 'try.file',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: () => {
            throw options.errors.draft_not_found({
              message: `No draft has that id: the server keeps no draft ${unreviewedRefusal}.`,
            });
          },
        }),
      ),
    },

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

            dependencies.live.set(put.value);

            return { hash: put.value.hash, manifest: { ...put.value.manifest } };
          },
        }),
      ),
    },
  };
}

function toSourceFiles(files: Readonly<Record<string, string>>): ReadonlyMap<string, Uint8Array> {
  const encoder = new TextEncoder();

  return new Map(Object.entries(files).map(([path, text]) => [path, encoder.encode(text)]));
}
