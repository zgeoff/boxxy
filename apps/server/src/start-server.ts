import { readAttempt } from '@boxxy/dispatch';
import { describeThrown } from '@boxxy/engine';
import { createSubprocessHost } from '@boxxy/evaluator-subprocess';
import { createVersions } from '@boxxy/versions';
import { createBackgroundWork, systemClock, toExactOptional } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { buildServedRouter } from './calls/build-served-router.ts';
import { createMCPHandler } from './calls/create-mcp-handler.ts';
import { createRPCHandler } from './calls/create-rpc-handler.ts';
import {
  backgroundStopMs,
  dispatchIntervalMs,
  idleTimeoutSeconds,
  outboxBatchSize,
  rpcPrefix,
  sendIntervalMs,
} from './constants.ts';
import { createDispatcher } from './dispatch/create-dispatcher.ts';
import { createDrafts } from './drafts/create-drafts.ts';
import { makeExpiryPass } from './drafts/make-expiry-pass.ts';
import { createTrackedHost } from './evaluators/create-tracked-host.ts';
import { createDeliverer } from './feeds/create-deliverer.ts';
import type { Deliverer } from './feeds/create-deliverer.ts';
import { startFeeds } from './feeds/start-feeds.ts';
import type { RunningFeeds } from './feeds/start-feeds.ts';
import { startLoop } from './loops/start-loop.ts';
import { makeBindingsReader } from './outbox/make-bindings-reader.ts';
import { makeOutboxPass } from './outbox/make-outbox-pass.ts';
import { buildHostedWorkers } from './plugins/build-hosted-workers.ts';
import { collectInstalled } from './plugins/collect-installed.ts';
import { collectStartRefusals } from './plugins/collect-start-refusals.ts';
import { createFunctionWorker } from './plugins/create-function-worker.ts';
import { createTryEnds } from './tries/create-try-ends.ts';
import type { RunningServer, ServerParts } from './types.ts';
import { createLiveVersion } from './versions/create-live-version.ts';
import { loadSavedVersions } from './versions/load-saved-versions.ts';
import { createAwaitingFeed } from './watch/create-awaiting-feed.ts';
import { createEndedFeed } from './watch/create-ended-feed.ts';

// Starts the server with the parts the server install picks, or throws at start-up with each part
// that can't start.
export async function startServer(parts: ServerParts): Promise<RunningServer> {
  const refusals = collectStartRefusals(parts.plugins, parts.middleware);

  if (refusals.length > 0) {
    throw new Error(`the server can't start: ${refusals.join('; ')}`);
  }

  const dispatchMs = parts.loopIntervals?.dispatchMs ?? dispatchIntervalMs;
  const sendMs = parts.loopIntervals?.sendMs ?? sendIntervalMs;

  invariant(
    dispatchMs > 0 && sendMs > 0,
    'a loop rest of 0 ms or less would run its loop flat out',
  );

  const clock = systemClock;
  const log = writeLogLine;

  const evaluators = createTrackedHost(
    createSubprocessHost(
      toExactOptional({
        clock,
        commandPrefix: parts.config.evaluatorCommandPrefix,
        limits: parts.evaluatorLimits,
      }),
    ),
  );

  const live = createLiveVersion();

  const versions = createVersions({
    bundler: parts.bundler,
    host: evaluators.host,
    installed: collectInstalled(parts.plugins),
    judges: parts.plugins,
    acceptsDrafts: parts.config.drafts === 'accepted',
    writeLive: (version) =>
      parts.store.withTransaction((transaction) => transaction.writeLiveVersion(version)),
  });

  // before the listener answers a call and before any loop starts, so no pass finds an open attempt
  // whose saved version is not loaded yet
  await loadSavedVersions({
    store: parts.store,
    versions,
    live,
    reporters: parts.plugins.flatMap((plugin) =>
      Object.values(plugin.reporters ?? {}).map((reporter) => reporter.reporter.name),
    ),
    log,
  });

  const tries = createTryEnds({ store: parts.store, plugins: parts.plugins, log });
  const drafts = createDrafts(parts.maxDrafts);

  const awaiting = await createAwaitingFeed(parts.store);

  const ended = createEndedFeed(parts.store);

  const router = buildServedRouter({
    versions,
    live,
    middleware: parts.middleware,
    store: parts.store,
    clock,
    drafts,
    tries,
    awaiting,
    ended,
    authDoor: parts.authDoor ?? null,
  });

  const handler = createRPCHandler(router, idleTimeoutSeconds);
  const mcp = createMCPHandler(router);

  const listener = Bun.serve({
    hostname: parts.config.hostname,
    port: parts.config.port,
    idleTimeout: idleTimeoutSeconds,
    fetch: async (request) => {
      const handled = await handler.handle(request, {
        prefix: rpcPrefix,
        context: { request, caller: null, depth: 0 },
      });

      return handled.response ?? new Response('No procedure has that path.', { status: 404 });
    },
  });

  const findVersion = versions.find;

  const functionWorker = createFunctionWorker({
    functions: new Map(parts.plugins.flatMap((plugin) => Object.entries(plugin.functions))),
    clock,
    readTimeoutMinutes: async (attemptId) => {
      const attempt = await readAttempt(parts.store, attemptId);

      const version = findVersion(attempt.version);
      const recipe = version?.manifest.recipes.find((each) => each.name === attempt.recipe);

      invariant(recipe, `the server keeps no recipe ${attempt.recipe} of ${attempt.version}`);

      return recipe.timeoutMinutes;
    },
  });

  const background = createBackgroundWork({
    clock,
    onError: (error, label) => {
      log(`${label} failed: ${describeThrown(error)}`);
    },
  });

  const dispatcher = createDispatcher({
    store: parts.store,
    versions,
    live,
    workers: buildHostedWorkers(parts.plugins, functionWorker),
    clock,
    awaiting,
    background,
    log,
  });

  const sendOutbox = makeOutboxPass({
    store: parts.store,
    sinks: parts.plugins.flatMap((plugin) => plugin.sinks ?? []),
    reporters: parts.plugins.flatMap((plugin) => Object.values(plugin.reporters ?? {})),
    readBindings: makeBindingsReader({ store: parts.store, findVersion: versions.find, log }),
    batchSize: outboxBatchSize,
    log,
  });

  const stops = [
    startLoop(
      { name: 'dispatch', runPass: dispatcher.runPass, intervalMs: dispatchMs },
      clock,
      log,
    ),
    startLoop({ name: 'ended watch', runPass: ended.runRead, intervalMs: dispatchMs }, clock, log),
    startLoop({ name: 'outbox sender', runPass: sendOutbox, intervalMs: sendMs }, clock, log),
    startLoop({ name: 'try ends', runPass: tries.runPass, intervalMs: dispatchMs }, clock, log),
    startLoop(
      {
        name: 'draft expiry',
        runPass: makeExpiryPass({ store: parts.store, drafts, clock }),
        intervalMs: dispatchMs,
      },
      clock,
      log,
    ),
  ];

  const stopServing = async (): Promise<void> => {
    // An open watch keeps its response open, and the listener's stop waits for every response.
    awaiting.close();
    ended.close();

    await listener.stop();
    await mcp.close();
    await Promise.all(stops.map((stop) => stop()));

    evaluators.stopAll();

    // before the caller closes the store that this work writes to
    const stopped = await background.stop(backgroundStopMs);

    if (stopped.unfinished.length > 0) {
      log(`the server stopped with work unfinished: ${stopped.unfinished.join(', ')}`);
    }
  };

  // The feeds start last, once the server can answer what they deliver.
  const deliverer = createDeliverer({ store: parts.store, evaluator: versions, live, clock, log });

  const feeds = await startFeedsOrStop(parts.plugins, deliverer, log, stopServing);

  return {
    url: listener.url.origin,
    serveMCP: mcp.serveMCP,
    stop: async () => {
      await feeds.stop();

      await stopServing();
    },
  };
}

function writeLogLine(line: string): void {
  process.stderr.write(`${line}\n`);
}

// A feed that fails to start stops the server, which the caller then never gets.
async function startFeedsOrStop(
  plugins: ServerParts['plugins'],
  deliverer: Deliverer,
  log: (line: string) => void,
  stopServing: () => Promise<void>,
): Promise<RunningFeeds> {
  try {
    return await startFeeds(plugins, deliverer, log);
  } catch (error) {
    await stopServing();

    throw error;
  }
}
