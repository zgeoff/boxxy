import type { EvaluatorHost, EvaluatorProcess } from '@boxxy/engine';
import { createSubprocessHost } from '@boxxy/evaluator-subprocess';
import type { FactSink } from '@boxxy/model';
import { createVersions } from '@boxxy/versions';
import { RPCHandler } from '@orpc/server/fetch';
import { systemClock } from '@zgeoff/std';
import { buildServedRouter } from './calls/build-served-router.ts';
import { rpcPrefix, sendIntervalMs, sinkBatchSize } from './constants.ts';
import { createSinkSender } from './outbox/create-sink-sender.ts';
import { collectInstalled } from './plugins/collect-installed.ts';
import { collectStartRefusals } from './plugins/collect-start-refusals.ts';
import type { RunningServer, ServerParts } from './types.ts';

// Starts the server with the parts the server install picks, or throws at start-up with each part
// that can't start.
export function startServer(parts: ServerParts): Promise<RunningServer> {
  const refusals = collectStartRefusals(parts.plugins, parts.middleware);

  if (refusals.length > 0) {
    return Promise.reject(new Error(`the server can't start: ${refusals.join('; ')}`));
  }

  const clock = systemClock;
  const evaluators: EvaluatorProcess[] = [];
  const subprocessHost = createSubprocessHost({ clock });

  const host: EvaluatorHost = {
    start: (load) => {
      const evaluator = subprocessHost.start(load);

      evaluators.push(evaluator);

      return evaluator;
    },
  };

  const versions = createVersions({
    bundler: parts.bundler,
    host,
    installed: collectInstalled(parts.plugins),
    judges: parts.plugins,
  });

  const router = buildServedRouter({
    versions,
    middleware: parts.middleware,
    store: parts.store,
    clock,
  });

  const handler = new RPCHandler(router);

  const listener = Bun.serve({
    hostname: parts.config.hostname,
    port: parts.config.port,
    fetch: async (request) => {
      const handled = await handler.handle(request, {
        prefix: rpcPrefix,
        context: { request, caller: null, depth: 0 },
      });

      return handled.response ?? new Response('No procedure has that path.', { status: 404 });
    },
  });

  const stopSending = startSinkSending(
    parts,
    parts.plugins.flatMap((plugin) => plugin.sinks ?? []),
  );

  return Promise.resolve({
    url: listener.url.origin,
    stop: async () => {
      await listener.stop();

      await stopSending();

      for (const evaluator of evaluators) {
        evaluator.stop();
      }
    },
  });
}

// Sends the outbox to the sinks, one pass at a time, each pass one interval after the last ends.
// Returns a stop that waits for the pass in flight.
function startSinkSending(parts: ServerParts, sinks: readonly FactSink[]): () => Promise<void> {
  const sender = createSinkSender({ store: parts.store, sinks, batchSize: sinkBatchSize });
  let stopping = false;
  let inFlight: Promise<void> = Promise.resolve();

  const runPass = async (): Promise<void> => {
    try {
      const sent = await sender.runPass();

      for (const [name, answer] of sent) {
        if (answer.kind === 'stopped') {
          process.stderr.write(
            `the sink ${name} refused the batch from ${answer.sequence} (${answer.status}): ${answer.reason}; it gets nothing more until the server starts again\n`,
          );
        }
      }
    } catch (error) {
      process.stderr.write(`a pass of the sink sender failed: ${String(error)}\n`);
    }

    if (!stopping) {
      cancel = systemClock.schedule(startPass, sendIntervalMs);
    }
  };

  const startPass = (): void => {
    inFlight = runPass();
  };

  let cancel = systemClock.schedule(startPass, 0);

  return async () => {
    stopping = true;

    cancel();

    await inFlight;
  };
}
