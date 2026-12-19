import type { Evaluator, FlowFault } from '@boxxy/engine';
import type { ItemVersion } from '@boxxy/model';
import type { DispatchStore, FiledBy } from '../types.ts';
import { getVersionHash } from '../utils/get-version-hash.ts';
import { isRouteTimedOut } from '../utils/is-route-timed-out.ts';
import { writeFiling } from '../utils/write-filing.ts';
import { makeTimeoutRetry } from './make-timeout-retry.ts';

export interface FileItemInput {
  readonly store: DispatchStore;
  readonly evaluator: Pick<Evaluator, 'route'>;
  readonly item: {
    // the caller's stable key, which becomes the item's key
    readonly key: string;
    readonly type: string;
    readonly title: string;
    readonly body: string | null;
    readonly fields: Readonly<Record<string, unknown>>;
  };
  readonly version: ItemVersion;

  // the hash of the live version
  readonly live: string;
  readonly filedBy: FiledBy;

  // the try the item runs for; null for every other item
  readonly try: string | null;

  // ms since the epoch
  readonly now: number;
}

// `exists`: the store already holds an item under the key, so nothing is filed
export type Filed =
  | { readonly kind: 'filed'; readonly flow: string }
  | { readonly kind: 'exists' }
  | { readonly kind: 'refused'; readonly fault: FlowFault };

// Routes the item in the evaluator of its version, outside any store transaction, then files it with
// the flow the route picked and writes `item.filed`, in one transaction.
export async function fileItem(input: FileItemInput): Promise<Filed> {
  const isHeld = await input.store.withTransaction(
    async (transaction) => (await transaction.readItem(input.item.key)) !== null,
  );

  if (isHeld) {
    return { kind: 'exists' };
  }

  const version = getVersionHash(input.version, input.live);

  const request = {
    version,
    item: { ...input.item, body: input.item.body ?? '' },
    refuseUnknownFields: true,
  };

  const routed = await makeTimeoutRetry()(() => input.evaluator.route(request), isRouteTimedOut);

  if (!routed.ok) {
    return { kind: 'refused', fault: routed.failure };
  }

  return input.store.withTransaction(async (transaction) => {
    if ((await transaction.readItem(input.item.key)) !== null) {
      return { kind: 'exists' };
    }

    await writeFiling(transaction, {
      item: {
        ...input.item,
        version: input.version,
        flow: routed.value.flow,
        filedBy: input.filedBy,
        try: input.try,
        filedAt: input.now,
        copy: null,
      },
      version,
    });

    return { kind: 'filed', flow: routed.value.flow };
  });
}
