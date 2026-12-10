import type { FactSink } from '@boxxy/model';
import { match } from 'ts-pattern';
import type { DispatchStore, OutboxReader } from '../types.ts';

export interface SinkBatchInput {
  readonly store: DispatchStore;
  readonly sink: FactSink;

  // the most facts in one batch
  readonly batchSize: number;
}

// `stopped`: the sink refused the batch or itself, so the sender gives it nothing more until the
// server starts again. `sequence` is the batch's first.
export type SinkSent =
  | { readonly kind: 'idle' }
  | { readonly kind: 'stored'; readonly through: number }
  | { readonly kind: 'retry'; readonly reason: string }
  | {
      readonly kind: 'stopped';
      readonly sequence: number;
      readonly status: number;
      readonly reason: string;
    };

// Sends the sink the facts after its cursor, in sequence order, outside any store transaction. The
// cursor moves only when the sink answers `stored`. A batch the sink answered `retry` to is sent
// again whole, with no fact written since added to it and none taken out of it.
export async function writeSinkBatch(input: SinkBatchInput): Promise<SinkSent> {
  const reader: OutboxReader = { kind: 'sink', name: input.sink.name };

  const read = await input.store.withTransaction(async (transaction) => {
    const cursor = await transaction.readCursor(reader);

    const after = cursor?.sequence ?? 0;
    const retryThrough = cursor?.retryThrough ?? null;

    // A batch waiting on a retry is read whole, whatever the batch size is now; the sequence has
    // no gap, so the batch holds one fact per number.
    const facts = await transaction.readFacts({
      after,
      through: retryThrough,
      limit: retryThrough === null ? input.batchSize : retryThrough - after,
    });

    return { cursor, facts };
  });

  const cursor = read.cursor;
  const facts = read.facts;
  const first = facts.at(0);
  const last = facts.at(-1);

  if (first === undefined || last === undefined) {
    return { kind: 'idle' };
  }

  const answer = await input.sink.send(facts);

  return match(answer)
    .returnType<Promise<SinkSent>>()
    .with({ kind: 'stored' }, async () => {
      await input.store.withTransaction((transaction) =>
        transaction.writeCursor(reader, { sequence: last.sequence, retryThrough: null }),
      );

      return { kind: 'stored', through: last.sequence };
    })
    .with({ kind: 'retry' }, async (retry) => {
      await input.store.withTransaction((transaction) =>
        transaction.writeCursor(reader, {
          sequence: cursor?.sequence ?? 0,
          retryThrough: last.sequence,
        }),
      );

      return { kind: 'retry', reason: retry.reason };
    })
    .with({ kind: 'refused-batch' }, { kind: 'refused-sink' }, (refused) =>
      Promise.resolve({
        kind: 'stopped',
        sequence: first.sequence,
        status: refused.status,
        reason: refused.reason,
      }),
    )
    .exhaustive();
}
