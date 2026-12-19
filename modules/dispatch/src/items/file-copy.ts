import { findBodyInFields } from '@boxxy/engine';
import type { Evaluation, Evaluator, FlowFault } from '@boxxy/engine';
import type { HistoryEntry } from '@boxxy/model';
import { match } from 'ts-pattern';
import { toUnscopedEntry } from '../evaluations/to-unscoped-entry.ts';
import type { DispatchStore, FiledBy, StoredItem } from '../types.ts';
import { isRouteTimedOut } from '../utils/is-route-timed-out.ts';
import { isTimedOut } from '../utils/is-timed-out.ts';
import { writeFiling } from '../utils/write-filing.ts';
import { makeTimeoutRetry } from './make-timeout-retry.ts';
import { pickReplayMove } from './pick-replay-move.ts';

export interface FileCopyInput {
  readonly store: DispatchStore;
  readonly evaluator: Pick<Evaluator, 'route' | 'evaluate'>;

  // the try item's key, which the store holds no item under
  readonly key: string;

  // the past item to copy, and the key whose first claim the copy cuts at
  readonly from: string;
  readonly at: string;

  // the hash of the draft's version, which the try item is pinned to
  readonly version: string;
  readonly filedBy: FiledBy;
  readonly try: string;

  // ms since the epoch
  readonly now: number;
}

// `not-found`: the store holds no past item under `from`; `not-run`: the past item never claimed a
// run under `at`; `not-wanted`: the draft's flow starts no run under `at` after the copied history;
// `continues`: the run under `at` continues the run under `continues`, whose chain starts at `first`
export type Copied =
  | { readonly kind: 'filed'; readonly flow: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'not-run' }

  // the past item's stored fields hold a `body` key, which no item filed now may hold
  | { readonly kind: 'body-in-fields' }
  | { readonly kind: 'refused'; readonly itemType: string; readonly fault: FlowFault }
  | { readonly kind: 'not-wanted' }
  | { readonly kind: 'continues'; readonly continues: string; readonly first: string };

// Files a try item that copies the past item's history up to the first claim under `at`, once the
// draft's flow, evaluated over that history, asks for a fresh run under `at`. The route and the
// evaluations run outside any store transaction.
export async function fileCopy(input: FileCopyInput): Promise<Copied> {
  const read = await input.store.withTransaction(async (transaction) => {
    const past = await transaction.readItem(input.from);

    return past === null
      ? null
      : { past, cut: await transaction.readClaimCut(input.from, input.at) };
  });

  if (read === null) {
    return { kind: 'not-found' };
  }

  const cut = read.cut;

  if (cut === null) {
    return { kind: 'not-run' };
  }

  const past = read.past;

  if (findBodyInFields(past.fields) !== null) {
    return { kind: 'body-in-fields' };
  }

  const retry = makeTimeoutRetry();

  const route = {
    version: input.version,
    item: toItemBase(input.key, past),
    refuseUnknownFields: false,
  };

  const routed = await retry(() => input.evaluator.route(route), isRouteTimedOut);

  if (!routed.ok) {
    return { kind: 'refused', itemType: past.type, fault: routed.failure };
  }

  const flow = routed.value.flow;

  // A past try's filing keys carry its scope, which the copy drops, as the refresh drops its own.
  const evaluateAt = (history: readonly HistoryEntry[]) => {
    const request = {
      version: input.version,
      flow,
      item: toItemBase(input.key, past),
      history: history.map((entry) => toUnscopedEntry(past.try, entry)),
      going: [],
      returned: {},
    };

    return retry(
      () => input.evaluator.evaluate(request),
      (evaluation) => evaluation.faults.some((fault) => isTimedOut(fault)),
    );
  };

  const evaluation = await evaluateAt(cut.history);

  const move = pickReplayMove(evaluation, input.at);

  return match(move)
    .returnType<Promise<Copied>>()
    .with({ kind: 'refuse' }, (refused) =>
      Promise.resolve({ kind: 'refused', itemType: past.type, fault: refused.fault }),
    )
    .with({ kind: 'not-wanted' }, () => Promise.resolve({ kind: 'not-wanted' }))
    .with({ kind: 'continue' }, async (continued) => {
      const chain = await readChainStart(input, continued.continues, evaluateAt);

      return chain.kind === 'refused'
        ? { kind: 'refused', itemType: past.type, fault: chain.fault }
        : { kind: 'continues', continues: continued.continues, first: chain.first };
    })
    .with({ kind: 'start' }, async () => {
      await input.store.withTransaction(async (transaction) => {
        await writeFiling(transaction, {
          item: {
            key: input.key,
            type: past.type,
            title: past.title,
            body: past.body,
            fields: past.fields,
            version: { kind: 'pinned', version: input.version },
            flow,
            filedBy: input.filedBy,
            try: input.try,
            filedAt: input.now,
            copy: { from: input.from, at: input.at, through: cut.through, rerun: cut.recorded },
          },
          version: input.version,
        });

        await transaction.writeCopiedHistory({
          item: input.key,
          from: input.from,
          through: cut.through,
          unscope: past.try,
        });
      });

      return { kind: 'filed', flow };
    })
    .exhaustive();
}

function toItemBase(key: string, past: StoredItem) {
  return { key, type: past.type, title: past.title, body: past.body ?? '', fields: past.fields };
}

type ChainStart =
  | { readonly kind: 'found'; readonly first: string }
  | { readonly kind: 'refused'; readonly fault: FlowFault };

// The first key of the chain of sessions that ends at the key, each run's `continues` read over the
// history up to its first claim. A flow can order two runs both ways, so the walk stops at a repeat.
async function readChainStart(
  input: FileCopyInput,
  key: string,
  evaluateAt: (history: readonly HistoryEntry[]) => Promise<Evaluation>,
): Promise<ChainStart> {
  const seen = new Set<string>();

  let first = key;

  while (!seen.has(first)) {
    seen.add(first);

    const current = first;

    const cut = await input.store.withTransaction((transaction) =>
      transaction.readClaimCut(input.from, current),
    );

    if (cut === null) {
      return { kind: 'found', first };
    }

    const evaluation = await evaluateAt(cut.history);

    const move = pickReplayMove(evaluation, current);

    if (move.kind === 'refuse') {
      return { kind: 'refused', fault: move.fault };
    }

    if (move.kind !== 'continue') {
      return { kind: 'found', first };
    }

    first = move.continues;
  }

  return { kind: 'found', first };
}
