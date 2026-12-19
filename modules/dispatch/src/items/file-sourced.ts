import { formatFault } from '@boxxy/engine';
import type { Evaluator, FlowFault } from '@boxxy/engine';
import type { Filing } from '@boxxy/kit';
import invariant from 'tiny-invariant';
import type { DispatchStore } from '../types.ts';
import { isTimedOut } from '../utils/is-timed-out.ts';
import { writeFiling } from '../utils/write-filing.ts';
import { makeTimeoutRetry } from './make-timeout-retry.ts';

export interface FileSourcedInput {
  readonly store: DispatchStore;
  readonly evaluator: Pick<Evaluator, 'fire' | 'route'>;

  // the source's name, which each item it files names in `filedBy`
  readonly source: string;

  // the hash of the live version that the delivery took, which runs the source and routes each
  // filing and which each item then follows
  readonly version: string;

  // ISO 8601
  readonly at: string;

  // as the feed gave it
  readonly payload: unknown;

  // ms since the epoch
  readonly now: number;
}

// `filed`: the keys of the new items, none when each filing's key was held or the source filed
// nothing. `retry`: the same payload can pass later. `refused`: it fails again until the deployment
// changes.
export type Sourced =
  | { readonly kind: 'filed'; readonly items: readonly string[] }
  | { readonly kind: 'retry'; readonly reason: string }
  | { readonly kind: 'refused'; readonly reason: string };

// Runs the source in the evaluator of its version, outside any store transaction, and routes each
// filing under a key the store doesn't hold yet. Then it checks the keys again and files every one
// in one transaction, with `filedBy` naming the source, or files none of them.
export async function fileSourced(input: FileSourcedInput): Promise<Sourced> {
  const live = await input.store.withTransaction(async (transaction) => {
    const items = await transaction.readItems({ live: true, source: input.source });

    return items.map((item) => item.key);
  });

  // The fire and each route share one count of timeouts, as one filing's requests do.
  const retry = makeTimeoutRetry();

  const fired = await retry(
    () =>
      input.evaluator.fire({
        version: input.version,
        source: input.source,
        at: input.at,
        payload: input.payload,
        live,
      }),
    (answer) => !answer.ok && isTimedOut(answer.failure),
  );

  if (!fired.ok) {
    return pickFailure(input.source, fired.failure, 'runs');
  }

  const fresh = await readFresh(input.store, fired.value);

  const routes = new Map<string, string>();

  for (const filing of fresh) {
    const routed = await retry(
      () =>
        input.evaluator.route({
          version: input.version,
          item: { ...filing, body: filing.body ?? '' },
          refuseUnknownFields: false,
        }),
      (answer) => !answer.ok && isTimedOut(answer.failure),
    );

    if (!routed.ok) {
      return pickFailure(input.source, routed.failure, `files ${filing.key}`);
    }

    routes.set(filing.key, routed.value.flow);
  }

  const items = await input.store.withTransaction(async (transaction) => {
    const written: string[] = [];

    for (const filing of fresh) {
      if ((await transaction.readItem(filing.key)) !== null) {
        continue;
      }

      const flow = routes.get(filing.key);

      invariant(flow !== undefined, `the filing ${filing.key} has no route`);

      await writeFiling(transaction, {
        item: {
          key: filing.key,
          type: filing.type,
          title: filing.title,
          body: filing.body ?? null,
          fields: filing.fields,
          version: { kind: 'live' },
          flow,
          filedBy: { by: 'source', source: input.source },
          try: null,
          filedAt: input.now,
          copy: null,
        },
        version: input.version,
      });

      written.push(filing.key);
    }

    return written;
  });

  return { kind: 'filed', items };
}

// A source that ran out of time, or whose evaluator was lost, can pass on a later send of the same
// payload. Any other fault stays until the deployment changes.
function pickFailure(source: string, fault: FlowFault, doing: string): Sourced {
  const reason =
    fault.kind === 'payload-refused'
      ? formatFault(fault)
      : `the source ${source} ${doing} and fails: ${formatFault(fault)}`;

  return fault.kind === 'timed-out' || fault.kind === 'evaluator-lost'
    ? { kind: 'retry', reason }
    : { kind: 'refused', reason };
}

// The filings whose key the store holds no item under, held or ended, with a key the batch repeats
// kept once.
function readFresh(store: DispatchStore, filings: readonly Filing[]): Promise<readonly Filing[]> {
  const unique = [...new Map(filings.map((filing) => [filing.key, filing])).values()];

  return store.withTransaction(async (transaction) => {
    const fresh: Filing[] = [];

    for (const filing of unique) {
      if ((await transaction.readItem(filing.key)) === null) {
        fresh.push(filing);
      }
    }

    return fresh;
  });
}
