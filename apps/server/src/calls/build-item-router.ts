import { closeItem, editItem, fileItem, readWhy, writeMessage } from '@boxxy/dispatch';
import type { AwaitingChange, Policy, StoredItem } from '@boxxy/dispatch';
import { findBodyInFields, formatFault } from '@boxxy/engine';
import type { Version } from '@boxxy/engine';
import type { JsonSchema } from '@boxxy/kit';
import type { AnyORPCError } from '@orpc/server';
import { toExactOptional } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { z } from 'zod';
import type { EndedChange } from '../watch/create-ended-feed.ts';
import { buildFilingRefusal } from './build-filing-refusal.ts';
import type { ServedImplementer } from './build-served-implementer.ts';
import { findCallVersion } from './find-call-version.ts';
import { getCallVersion } from './get-call-version.ts';
import type { CallDependencies, Serve } from './types.ts';

type WatchEvent = AwaitingChange | EndedChange;

interface OpenItemErrors {
  readonly item_not_found: () => AnyORPCError;
  readonly item_ended: () => AnyORPCError;
}

// the item calls, each behind the middleware chain
export function buildItemRouter(
  implementer: ServedImplementer,
  serve: Serve,
  dependencies: CallDependencies,
) {
  const store = dependencies.store;

  // The live version's hash, which each item fact names. Before the first put the call fails, so no
  // fact names a version that no put can load.
  const getLiveHash = (): string => getCallVersion(dependencies, { kind: 'live' }).hash;

  const readOpenItem = async (key: string, errors: OpenItemErrors): Promise<StoredItem> => {
    const item = await store.withTransaction((transaction) => transaction.readItem(key));

    if (item === null) {
      throw errors.item_not_found();
    }

    if (item.ended !== null) {
      throw errors.item_ended();
    }

    return item;
  };

  // the issues the item type's schema, in the item's version, finds in new fields
  const readFieldsIssues = async (
    item: StoredItem,
    fields: Readonly<Record<string, unknown>>,
  ): Promise<readonly string[]> => {
    const version = getCallVersion(dependencies, item.version);

    const parsed = await dependencies.versions.parse({
      version: version.hash,
      kind: 'fields',
      itemType: item.type,
      value: fields,
    });

    return parsed.ok ? [] : parsed.failure;
  };

  return {
    file: implementer.item.file.handler((options) =>
      serve({
        name: 'item.file',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async (caller) => {
          const input = options.input;

          // checked before the key, so a repeat with misplaced text hears where the text belongs
          const misplaced = findBodyInFields(input.fields);

          if (misplaced !== null) {
            throw options.errors.fields_refused({
              message: `The item type ${input.type} refuses the fields: ${misplaced}`,
            });
          }

          // a key already filed answers before the route, which needs a live version
          const held = await store.withTransaction((transaction) =>
            transaction.readItem(input.key),
          );

          if (held !== null) {
            return { item: input.key, filed: false };
          }

          const live = getCallVersion(dependencies, { kind: 'live' });

          if (!live.manifest.itemTypes.some((itemType) => itemType.name === input.type)) {
            throw options.errors.item_type_unknown({
              message: `The live version ${live.hash} has no item type ${input.type}.`,
            });
          }

          const filed = await fileItem({
            store,
            evaluator: dependencies.versions,
            item: {
              key: input.key,
              type: input.type,
              title: input.title,
              body: input.body ?? null,
              fields: input.fields,
            },
            version: { kind: 'live' },
            live: live.hash,
            filedBy: { by: 'person', who: caller },
            try: null,
            now: dependencies.clock.now(),
          });

          return match(filed)
            .with({ kind: 'filed' }, () => ({ item: input.key, filed: true }))
            .with({ kind: 'exists' }, () => ({ item: input.key, filed: false }))
            .with({ kind: 'refused' }, (refused) => {
              throw buildFilingRefusal(input.type, refused.fault, options.errors.fields_refused);
            })
            .exhaustive();
        },
      }),
    ),

    send: implementer.item.send.handler((options) =>
      serve({
        name: 'item.send',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async (caller) => {
          const input = options.input;

          const item = await readOpenItem(input.item, options.errors);

          const version = getCallVersion(dependencies, item.version);
          const contracts = version.manifest.contracts.receives;
          const receives = Object.hasOwn(contracts, item.flow) ? contracts[item.flow] : undefined;

          if (receives === undefined || !Object.hasOwn(receives, input.message)) {
            throw options.errors.message_unknown({
              message: `The flow ${item.flow} receives no message ${input.message}.`,
            });
          }

          const parsed = await dependencies.versions.parse({
            version: version.hash,
            kind: 'message',
            flow: item.flow,
            message: input.message,
            value: input.value,
          });

          if (!parsed.ok) {
            const schema = findMessageSchema(version, item.flow, input.message);

            invariant(schema !== null, 'the manifest holds a schema for each message it receives');

            throw options.errors.message_refused({
              message: `The flow ${item.flow} refuses the message ${input.message}: ${parsed.failure.join('; ')}. It takes: ${JSON.stringify(schema)}`,
            });
          }

          // The history stores the message as JSON, which would empty a Map and throw on a BigInt.
          const stored = z.json().safeParse(parsed.value);

          if (!stored.success) {
            throw options.errors.message_refused({
              message: `The flow ${item.flow} refuses the message ${input.message}: its schema turns the value into one that is not JSON.`,
            });
          }

          const written = await writeMessage({
            store,
            item: item.key,
            name: input.message,
            value: stored.data,
            by: caller,
            live: getLiveHash(),
            now: dependencies.clock.now(),
          });

          return match(written)
            .with({ kind: 'received' }, (received) => ({
              item: item.key,
              message: input.message,
              sequence: received.sequence,
            }))
            .with({ kind: 'not-found' }, () => {
              throw options.errors.item_not_found();
            })
            .with({ kind: 'ended' }, () => {
              throw options.errors.item_ended();
            })
            .exhaustive();
        },
      }),
    ),

    get: implementer.item.get.handler((options) =>
      serve({
        name: 'item.get',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async () => {
          const item = await store.withTransaction((transaction) =>
            transaction.readItem(options.input.item),
          );

          if (item === null) {
            throw options.errors.item_not_found();
          }

          const read = {
            item: item.key,
            type: item.type,
            title: item.title,
            body: item.body,
            fields: { ...item.fields },
            live: item.ended === null,
          };

          if (options.input.result !== true) {
            return read;
          }

          return {
            ...read,
            result:
              item.ended === null
                ? null
                : { reason: item.ended.reason, value: item.ended.value ?? null },
          };
        },
      }),
    ),

    list: implementer.item.list.handler((options) =>
      serve({
        name: 'item.list',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async () => {
          const items = await store.withTransaction((transaction) =>
            transaction.readItems(
              toExactOptional({ type: options.input.type, live: options.input.live }),
            ),
          );

          return {
            items: items.map((item) => ({
              item: item.key,
              type: item.type,
              title: item.title,
              live: item.ended === null,
            })),
          };
        },
      }),
    ),

    edit: implementer.item.edit.handler((options) =>
      serve({
        name: 'item.edit',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async () => {
          const input = options.input;

          const item = await readOpenItem(input.item, options.errors);

          if (input.fields !== undefined) {
            const misplaced = findBodyInFields(input.fields);

            const issues =
              misplaced === null ? await readFieldsIssues(item, input.fields) : [misplaced];

            if (issues.length > 0) {
              throw options.errors.fields_refused({
                message: `The item type ${item.type} refuses the fields: ${issues.join('; ')}`,
                data: { next: 'boxxy item edit --help' },
              });
            }
          }

          const edited = await editItem({
            store,
            ...toExactOptional({
              key: item.key,
              title: input.title,
              body: input.body,
              fields: input.fields,
            }),
            live: getLiveHash(),
            now: dependencies.clock.now(),
          });

          return match(edited)
            .with({ kind: 'edited' }, (done) => ({ item: item.key, changed: [...done.changed] }))
            .with({ kind: 'not-found' }, () => {
              throw options.errors.item_not_found();
            })
            .with({ kind: 'ended' }, () => {
              throw options.errors.item_ended();
            })
            .exhaustive();
        },
      }),
    ),

    close: implementer.item.close.handler((options) =>
      serve({
        name: 'item.close',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async () => {
          const closed = await closeItem({
            store,
            key: options.input.item,
            reason: options.input.reason,
            live: getLiveHash(),
            now: dependencies.clock.now(),
          });

          return match(closed)
            .with({ kind: 'closed' }, () => ({ item: options.input.item }))
            .with({ kind: 'not-found' }, () => {
              throw options.errors.item_not_found();
            })
            .with({ kind: 'ended' }, () => {
              throw options.errors.item_ended();
            })
            .exhaustive();
        },
      }),
    ),

    why: implementer.item.why.handler((options) =>
      serve({
        name: 'item.why',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async () => {
          const live = dependencies.live.find();

          const policy: Policy =
            live === null
              ? { limits: [], pools: [] }
              : { limits: live.manifest.limits, pools: live.manifest.pools };

          const why = await readWhy({
            store,
            key: options.input.item,
            policy,
            now: dependencies.clock.now(),
          });

          return match(why)
            .with({ kind: 'why' }, (found) => ({
              ...found.evaluation,
              reads: [...found.evaluation.reads],
              awaits: found.awaiting.map((awaited) => ({
                message: awaited.message,
                schema: findMessageSchema(
                  findCallVersion(dependencies, found.itemVersion),
                  found.evaluation.flow,
                  awaited.message,
                ),
                report: awaited.report,
              })),
              faults: found.faults.map((fault) => ({
                kind: fault.kind,
                message: formatFault(fault),
              })),
              wanted: found.wanted.map((state) => ({
                ...state,
                limits: [...state.limits],
                pausedUntil:
                  state.pausedUntil === null ? null : new Date(state.pausedUntil).toISOString(),
              })),
            }))
            .with({ kind: 'not-found' }, () => {
              throw options.errors.item_not_found();
            })
            .exhaustive();
        },
      }),
    ),

    // the live version's manifest as it stands, with no call to the evaluator
    types: implementer.item.types.handler((options) =>
      serve({
        name: 'item.types',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: () => {
          const live = getCallVersion(dependencies, { kind: 'live' });

          return Promise.resolve({
            version: live.hash,
            types: live.manifest.itemTypes.map((itemType) => ({
              name: itemType.name,
              flow: itemType.flow,
              fields: { ...itemType.fields },
            })),
          });
        },
      }),
    ),

    // The chain checks the caller once, before the stream starts, so a refusal answers the call
    // itself. The watch ends when the client goes or the server stops.
    watch: implementer.item.watch.handler((options) =>
      serve({
        name: 'item.watch',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: (): Promise<AsyncGenerator<WatchEvent, void, undefined>> => {
          const signal = options.signal ?? options.context.request.signal;

          if (options.input.ended === true) {
            return dependencies.ended.createWatch(signal, options.input.since ?? null);
          }

          return Promise.resolve(dependencies.awaiting.createWatch(signal));
        },
      }),
    ),
  };
}

function findMessageSchema(
  version: Version | null,
  flow: string,
  message: string,
): JsonSchema | null {
  if (version === null) {
    return null;
  }

  const messages = Object.hasOwn(version.manifest.messageInputSchemas, flow)
    ? version.manifest.messageInputSchemas[flow]
    : undefined;

  return messages !== undefined && Object.hasOwn(messages, message)
    ? (messages[message] ?? null)
    : null;
}
