import type { ReporterPort } from '@boxxy/kit/server';
import type { DispatchStore, OutboxReader } from '../types.ts';
import { buildDelivery } from './build-delivery.ts';
import { pickBindableFact } from './pick-bindable-fact.ts';
import type { BindableFact, DeliveryBinding } from './types.ts';

export interface ReporterDeliveriesInput {
  readonly store: DispatchStore;
  readonly reporter: ReporterPort;

  // The flow's binding of the fact to this reporter, in the version the item runs on; null when the
  // flow binds the fact to no reporter, or to another one.
  readonly readBinding: (fact: BindableFact) => Promise<DeliveryBinding | null>;

  // the most facts one call reads
  readonly batchSize: number;
}

// `passed`: the cursor's new sequence. `stopped`: the reporter refused the delivery, so the sender
// gives it nothing more until the server starts again.
export type ReporterSent =
  | { readonly kind: 'idle' }
  | { readonly kind: 'passed'; readonly through: number }
  | { readonly kind: 'retry'; readonly sequence: number; readonly reason: string }
  | { readonly kind: 'stopped'; readonly sequence: number; readonly reason: string };

// Offers the reporter each fact after its cursor, one delivery at a time, outside any transaction.
// The cursor passes each fact offered, and stops before one the reporter answered `retry` to.
export async function writeReporterDeliveries(
  input: ReporterDeliveriesInput,
): Promise<ReporterSent> {
  const reader: OutboxReader = { kind: 'reporter', name: input.reporter.reporter.name };

  const read = await input.store.withTransaction(async (transaction) => {
    const stored = await transaction.readCursor(reader);

    const after = stored?.sequence ?? 0;

    const facts = await transaction.readFacts({ after, through: null, limit: input.batchSize });

    return { after, facts };
  });

  const cursor = read.after;
  const facts = read.facts;
  let passed = cursor;
  let sent: ReporterSent | null = null;

  for (const fact of facts) {
    const bindable = pickBindableFact(fact, input.reporter.reporter.name);
    const binding = bindable === null ? null : await input.readBinding(bindable);

    if (bindable !== null && binding !== null) {
      const answer = await input.reporter.deliver(
        buildDelivery(bindable, binding),
        binding.settings,
      );

      if (answer.kind !== 'delivered') {
        sent = {
          kind: answer.kind === 'retry' ? 'retry' : 'stopped',
          sequence: fact.sequence,
          reason: answer.reason,
        };

        break;
      }
    }

    passed = fact.sequence;
  }

  if (passed !== cursor) {
    await input.store.withTransaction((transaction) =>
      transaction.writeCursor(reader, { sequence: passed, retryThrough: null }),
    );
  }

  return sent ?? (passed === cursor ? { kind: 'idle' } : { kind: 'passed', through: passed });
}
