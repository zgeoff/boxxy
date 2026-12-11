import type { Evaluation, Evaluator, FlowFault } from '@boxxy/engine';
import type { HistoryEntry } from '@boxxy/model';
import type { DispatchStore, FiledBy, StoredItem } from '../types.ts';
import { writeFiling } from '../utils/write-filing.ts';
import { findWantedStart } from './find-wanted-start.ts';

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
  | { readonly kind: 'refused'; readonly itemType: string; readonly fault: FlowFault }
  | { readonly kind: 'not-wanted' }
  | { readonly kind: 'continues'; readonly continues: string; readonly first: string };

// Files a try item that copies the past item's history up to the first claim under `at`, once the
// draft's flow, evaluated over that history, asks for a fresh run under `at`. The route and the
// evaluations run outside any store transaction, and a refusal files nothing.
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

  const routed = await input.evaluator.route({
    version: input.version,
    item: toItemBase(input.key, past),
  });

  if (!routed.ok) {
    return { kind: 'refused', itemType: past.type, fault: routed.failure };
  }

  const flow = routed.value.flow;

  const evaluateAt = (history: readonly HistoryEntry[]) =>
    input.evaluator.evaluate({
      version: input.version,
      flow,
      item: toItemBase(input.key, past),
      history,
      going: [],
      returned: {},
    });

  const evaluation = await evaluateAt(cut.history);

  const start = findWantedStart(evaluation, input.at);

  if (start === null) {
    return { kind: 'not-wanted' };
  }

  if (start.continues !== null) {
    const first = await readChainStart(input, start.continues, evaluateAt);

    return { kind: 'continues', continues: start.continues, first };
  }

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
        copy: { from: input.from, at: input.at, rerun: cut.recorded },
      },
      version: input.version,
    });

    await transaction.writeCopiedHistory({
      item: input.key,
      from: input.from,
      through: cut.through,
    });
  });

  return { kind: 'filed', flow };
}

function toItemBase(key: string, past: StoredItem) {
  return { key, type: past.type, title: past.title, body: past.body ?? '', fields: past.fields };
}

// The first key of the chain of sessions that ends at the key: each run's `continues`, as the
// draft's flow asks for it over the history up to the past item's first claim under that run's key.
async function readChainStart(
  input: FileCopyInput,
  key: string,
  evaluateAt: (history: readonly HistoryEntry[]) => Promise<Evaluation>,
): Promise<string> {
  let first = key;

  for (;;) {
    const current = first;

    const cut = await input.store.withTransaction((transaction) =>
      transaction.readClaimCut(input.from, current),
    );

    if (cut === null) {
      return first;
    }

    const evaluation = await evaluateAt(cut.history);

    const continues = findWantedStart(evaluation, current)?.continues ?? null;

    if (continues === null) {
      return first;
    }

    first = continues;
  }
}
