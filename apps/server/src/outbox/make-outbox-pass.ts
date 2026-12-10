import type { BindableFact, DeliveryBinding, DispatchStore } from '@boxxy/dispatch';
import type { ReporterPort } from '@boxxy/kit/server';
import type { FactSink } from '@boxxy/model';
import { match } from 'ts-pattern';
import { createReporterSender } from './create-reporter-sender.ts';
import { createSinkSender } from './create-sink-sender.ts';

export interface OutboxPassDependencies {
  readonly store: DispatchStore;
  readonly sinks: readonly FactSink[];
  readonly reporters: readonly ReporterPort[];
  readonly readBindings: (
    fact: BindableFact,
    reporter: string,
  ) => Promise<readonly DeliveryBinding[]>;

  // the most facts one call reads, for a sink and for a reporter
  readonly batchSize: number;
  readonly log: (line: string) => void;
}

// One pass of the outbox's sender: a batch to each sink, then the facts after its cursor to each
// reporter. It logs a reader stuck on one reason once, and again only once the reason changes or the
// reader takes its facts.
export function makeOutboxPass(dependencies: OutboxPassDependencies): () => Promise<void> {
  const sinks = createSinkSender({
    store: dependencies.store,
    sinks: dependencies.sinks,
    batchSize: dependencies.batchSize,
  });

  const reporters = createReporterSender({
    store: dependencies.store,
    reporters: dependencies.reporters,
    readBindings: dependencies.readBindings,
    batchSize: dependencies.batchSize,
  });

  // the reason each reader last couldn't take its facts, by reader
  const waitReasons = new Map<string, string>();

  const logWait = (reader: string, reason: string, line: string): void => {
    if (waitReasons.get(reader) !== reason) {
      dependencies.log(line);
    }

    waitReasons.set(reader, reason);
  };

  return async () => {
    for (const [name, answer] of await sinks.runPass()) {
      const reader = `sink ${name}`;

      match(answer)
        .with({ kind: 'stopped' }, (stopped) => {
          dependencies.log(
            `the sink ${name} refused the batch from ${stopped.sequence} (${stopped.status}): ${stopped.reason}; it gets nothing more until the server starts again`,
          );
        })
        .with({ kind: 'retry' }, (retry) => {
          logWait(
            reader,
            retry.reason,
            `the sink ${name} couldn't take its next batch: ${retry.reason}; the server sends it again each pass`,
          );
        })
        .with({ kind: 'stored' }, { kind: 'idle' }, () => {
          waitReasons.delete(reader);
        })
        .exhaustive();
    }

    for (const [name, answer] of await reporters.runPass()) {
      const reader = `reporter ${name}`;

      match(answer)
        .with({ kind: 'stopped' }, (stopped) => {
          dependencies.log(
            `the reporter ${name} refused the fact ${stopped.sequence}: ${stopped.reason}; it gets nothing more until the server starts again`,
          );
        })
        .with({ kind: 'retry' }, (retry) => {
          logWait(
            reader,
            retry.reason,
            `the reporter ${name} couldn't take the fact ${retry.sequence}: ${retry.reason}; the server offers it again each pass`,
          );
        })
        .with({ kind: 'failed' }, (failed) => {
          logWait(
            reader,
            failed.reason,
            `the server couldn't read what to deliver to the reporter ${name}: ${failed.reason}; it tries again each pass`,
          );
        })
        .with({ kind: 'passed' }, { kind: 'idle' }, () => {
          waitReasons.delete(reader);
        })
        .exhaustive();
    }
  };
}
