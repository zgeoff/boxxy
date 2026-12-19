import { fileCopy, fileItem } from '@boxxy/dispatch';
import { findBodyInFields } from '@boxxy/engine';
import type { AnyORPCError } from '@orpc/server';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { maxDrafts } from '../constants.ts';
import type { Draft } from '../drafts/create-drafts.ts';
import { buildTryComparison } from '../tries/build-try-comparison.ts';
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
            throw options.errors.draft_refused({
              message:
                "The server refuses every plan: it doesn't evaluate a working tree's flows over the items yet. To see what a change does to a real item, put a draft and file a try on it.",
              data: { next: 'boxxy draft put --help' },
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

            const tryID = `t_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
            const key = `try/${tryID}`;

            // checked before the live version, so a try with misplaced text hears where it belongs
            if (input.form === 'fresh') {
              const misplaced = findBodyInFields(input.fields);

              if (misplaced !== null) {
                throw options.errors.fields_refused({
                  message: `The item type ${input.type} refuses the fields: ${misplaced}`,
                });
              }
            }

            // dispatch refreshes and claims nothing until the server keeps a live version again
            const live = getCallVersion(dependencies, { kind: 'live' });

            const refusal = await match(input)
              .returnType<Promise<AnyORPCError | null>>()
              .with({ form: 'copy' }, async (copy) => {
                const copied = await fileCopy({
                  store: dependencies.store,
                  evaluator: dependencies.versions,
                  key,
                  from: copy.from,
                  at: copy.at,
                  version: draft.version,
                  filedBy: { by: 'person', who: caller },
                  try: tryID,
                  now,
                });

                return match(copied)
                  .returnType<AnyORPCError | null>()
                  .with({ kind: 'filed' }, () => null)
                  .with({ kind: 'not-found' }, () =>
                    options.errors.item_not_found({ message: `No item has the key ${copy.from}.` }),
                  )
                  .with({ kind: 'not-run' }, () =>
                    options.errors.try_key_not_wanted({
                      message: `${copy.from} never ran ${copy.at}, so no copy cuts there.`,
                      data: { next: `boxxy history pull ${copy.from}` },
                    }),
                  )
                  .with({ kind: 'body-in-fields' }, () =>
                    options.errors.fields_refused({
                      message: `The past item ${copy.from} holds its text in fields.body, which no item filed now may hold, so a try can't copy it. File a fresh try on the draft with the text in the top-level body input.`,
                      data: { next: 'boxxy try --help' },
                    }),
                  )
                  .with({ kind: 'refused' }, (refused) =>
                    buildFilingRefusal(
                      refused.itemType,
                      refused.fault,
                      options.errors.fields_refused,
                    ),
                  )
                  .with({ kind: 'not-wanted' }, () =>
                    options.errors.try_key_not_wanted({
                      message: `The draft's flow does not ask for ${copy.at} after the history copied from ${copy.from}.`,
                      data: { next: `boxxy history pull ${copy.from}` },
                    }),
                  )
                  .with({ kind: 'continues' }, (continues) =>
                    options.errors.try_key_continues({
                      message: `The run at ${copy.at} continues ${continues.continues}'s session, which a copy can't carry. To try that session, copy ${copy.from} at ${continues.first}, its first run, on the draft ${copy.draft}.`,
                      data: {
                        next: `boxxy try --draft ${copy.draft} --from ${copy.from} --at ${continues.first}`,
                      },
                    }),
                  )
                  .exhaustive();
              })
              .with({ form: 'fresh' }, async (fresh) => {
                const filed = await fileItem({
                  store: dependencies.store,
                  evaluator: dependencies.versions,
                  item: {
                    key,
                    type: fresh.type,
                    title: fresh.title,
                    body: fresh.body ?? null,
                    fields: fresh.fields,
                  },
                  version: { kind: 'pinned', version: draft.version },
                  live: live.hash,
                  filedBy: { by: 'person', who: caller },
                  try: tryID,
                  now,
                });

                if (filed.kind === 'refused') {
                  return buildFilingRefusal(fresh.type, filed.fault, options.errors.fields_refused);
                }

                invariant(filed.kind === 'filed', `the new try item ${key} was already filed`);

                return null;
              })
              .exhaustive();

            if (refusal !== null) {
              throw refusal;
            }

            dependencies.drafts.addTry(draft, tryID);
            dependencies.tries.add(tryID, key);

            return { try: tryID, item: key };
          },
        }),
      ),

      get: implementer.try.get.handler((options) =>
        serve({
          name: 'try.get',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: async () => {
            const key = `try/${options.input.try}`;

            const read = await dependencies.store.withTransaction(async (transaction) => {
              const item = await transaction.readItem(key);

              if (item === null || item.try !== options.input.try) {
                return null;
              }

              return {
                item,
                evaluation: await transaction.readEvaluation(key),
                tryFacts: await transaction.readItemFacts(key),
                pastFacts:
                  item.copy === null ? [] : await transaction.readItemFacts(item.copy.from),
              };
            });

            if (read === null) {
              throw options.errors.item_not_found({
                message: `No try has the id ${options.input.try}. A try item's key is try/<try id>.`,
                data: { next: 'boxxy item list' },
              });
            }

            const item = read.item;

            invariant(item.version.kind === 'pinned', `the try item ${key} runs on live`);

            return {
              filed: {
                try: options.input.try,
                item: key,
                version: item.version.version,
                from: item.copy?.from ?? null,
                at: item.copy?.at ?? null,
              },
              state: { live: item.ended === null, verdict: read.evaluation?.verdict ?? null },
              ...buildTryComparison(read.tryFacts, read.pastFacts),
            };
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
