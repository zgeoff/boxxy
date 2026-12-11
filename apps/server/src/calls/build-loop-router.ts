import { fileItem } from '@boxxy/dispatch';
import invariant from 'tiny-invariant';
import { maxDrafts } from '../constants.ts';
import type { Draft } from '../drafts/create-drafts.ts';
import { buildFilingRefusal } from './build-filing-refusal.ts';
import type { ServedImplementer } from './build-served-implementer.ts';
import { formatPutRefusal } from './format-put-refusal.ts';
import { getCallVersion } from './get-call-version.ts';
import type { CallDependencies, Serve } from './types.ts';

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
              message:
                'The server plans no working tree. To see what a change does to a real item, put a draft and file a try on it.',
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
          answer: async (caller) => {
            const limitReached = () =>
              options.errors.draft_limit_reached({
                message: `The server already holds ${maxDrafts} drafts that have not expired.`,
              });

            // the server loads each draft's version for good, so it checks the limit before the load
            if (dependencies.drafts.isFull(dependencies.clock.now())) {
              throw limitReached();
            }

            const put = await dependencies.versions.put({
              commit: null,
              files: toSourceFiles(options.input.files),
            });

            if (!put.ok) {
              throw options.errors.draft_refused({
                message: formatPutRefusal('draft', put.failure),
              });
            }

            const draft = dependencies.drafts.put(caller, put.value.hash, dependencies.clock.now());

            if (draft === null) {
              throw limitReached();
            }

            return toDraftOutput(draft);
          },
        }),
      ),

      list: implementer.draft.list.handler((options) =>
        serve({
          name: 'draft.list',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: (caller) =>
            Promise.resolve({
              drafts: dependencies.drafts
                .list(caller, dependencies.clock.now())
                .map((draft) => toDraftOutput(draft)),
            }),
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
          answer: async (caller) => {
            const input = options.input;
            const now = dependencies.clock.now();
            const draft = dependencies.drafts.find(input.draft, caller, now);

            if (draft === null) {
              throw options.errors.draft_not_found({
                message: `You hold no draft ${input.draft} that has not expired.`,
              });
            }

            if (!('type' in input)) {
              throw options.errors.try_key_not_wanted({
                message:
                  'The server files no copy of a past item: file a fresh try of an item type.',
                data: { next: 'boxxy try file --help' },
              });
            }

            const live = getCallVersion(dependencies, { kind: 'live' });
            const tryID = `t_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
            const key = `try/${tryID}`;

            const filed = await fileItem({
              store: dependencies.store,
              evaluator: dependencies.versions,
              item: {
                key,
                type: input.type,
                title: input.title,
                body: input.body ?? null,
                fields: input.fields,
              },
              version: { kind: 'pinned', version: draft.version },
              live: live.hash,
              filedBy: { by: 'person', who: caller },
              try: tryID,
              now,
            });

            if (filed.kind === 'refused') {
              throw buildFilingRefusal(input.type, filed.fault, options.errors.fields_refused);
            }

            invariant(filed.kind === 'filed', `the new try item ${key} was already filed`);

            dependencies.drafts.addTry(draft.id, tryID);
            dependencies.tries.add(tryID, key);

            return { try: tryID, item: key };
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

function toDraftOutput(draft: Draft) {
  return {
    draft: draft.id,
    version: draft.version,
    expiresAt: new Date(draft.expiresAt).toISOString(),
  };
}
