import { writeSinkBatch } from '@boxxy/dispatch';
import type { DispatchStore, SinkSent } from '@boxxy/dispatch';
import { describeThrown } from '@boxxy/engine';
import type { FactSink } from '@boxxy/model';

export interface SinkSenderDependencies {
  readonly store: DispatchStore;
  readonly sinks: readonly FactSink[];

  // the most facts in one batch
  readonly batchSize: number;
}

export interface SinkSender {
  // Sends each sink that hasn't refused one batch, and returns each sink's answer by name. A sink
  // that refused is sent nothing more until the server starts again.
  readonly runPass: () => Promise<ReadonlyMap<string, SinkSent>>;
}

// The outbox keeps no memory of a refusal, so the sender holds each refused sink itself.
export function createSinkSender(dependencies: SinkSenderDependencies): SinkSender {
  const refused = new Set<string>();

  // A sink that throws answers `retry`, so it holds up no other sink and no reporter.
  const runSink = async (sink: FactSink): Promise<SinkSent> => {
    try {
      return await writeSinkBatch({
        store: dependencies.store,
        sink,
        batchSize: dependencies.batchSize,
      });
    } catch (error) {
      return { kind: 'retry', reason: describeThrown(error) };
    }
  };

  return {
    runPass: async () => {
      const sent = new Map<string, SinkSent>();

      for (const sink of dependencies.sinks) {
        if (refused.has(sink.name)) {
          continue;
        }

        const answer = await runSink(sink);

        if (answer.kind === 'stopped') {
          refused.add(sink.name);
        }

        sent.set(sink.name, answer);
      }

      return sent;
    },
  };
}
