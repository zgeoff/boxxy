import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { systemClock } from '@zgeoff/std';
import type { Server } from 'bun';
import { createPublicDoor } from '../../../adapters/auth-oauth/src/index.ts';
import type { McpServe, PublicDoor } from '../../../adapters/auth-oauth/src/index.ts';
import { startSpawn } from '../../../adapters/spawn-subprocess/src/index.ts';
import {
  createBunBundler,
  openSQLiteStore,
  tokenAuth,
} from '../../../apps/server/src/adapters/index.ts';
import { startServer } from '../../../apps/server/src/index.ts';
import type { RunningServer } from '../../../apps/server/src/index.ts';
import {
  writingProcesses,
  writingServer,
} from '../../../examples/deployment/src/writing/server/index.ts';
import { reporterJsonl } from '../../../plugins/reporter-jsonl/src/server/index.ts';
import { sinkJsonl } from '../../../plugins/sink-jsonl/src/server/index.ts';
import { workerProcess } from '../../../plugins/worker-process/src/server/index.ts';
import { agentSecret, exampleFolder, ownerToken, readerSecret, repoRoot } from './constants.ts';
import { runBoxxyInProcess } from './run-boxxy-in-process.ts';

export interface ExampleServer {
  readonly url: string;

  // the public door's MCP endpoint, on the door's own loopback listener
  readonly mcpURL: string;
  readonly stop: () => Promise<void>;
}

interface Opened {
  door?: PublicDoor;
  server?: RunningServer;
}

// A server install of boxxy's own parts and the example's writing plug-in, on localhost, which
// puts the example deployment through the real CLI so the server answers with it live. Its public
// door listens on a loopback port of its own, where the verify CLI's service clients sign in.
export async function startExampleServer(folder: string): Promise<ExampleServer> {
  await mkdir(folder, { recursive: true });

  const opened: Opened = {};

  // The door's public URL is the listener's own origin, so the listener starts before the door
  // opens, and answers 503 until it has.
  const listener = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request) =>
      opened.door === undefined
        ? new Response('The public door is not open.', { status: 503 })
        : opened.door.answerRequest(request),
  });

  const stop = (): Promise<void> => stopAll(opened, listener);

  try {
    const origin = listener.url.origin;

    const door = await openDoor(folder, origin, (request, auth) =>
      opened.server === undefined
        ? Promise.resolve(new Response('The server has not started.', { status: 503 }))
        : opened.server.serveMCP(request, auth),
    );

    opened.door = door;

    const server = await startExample(folder, door);

    opened.server = server;

    await putExample(server.url);

    return { url: server.url, mcpURL: `${origin}/mcp`, stop };
  } catch (error) {
    await stop().catch((stopError: unknown) => {
      throw new AggregateError([error, stopError], 'the example server failed to start and stop', {
        cause: error,
      });
    });

    throw error;
  }
}

// Stops the server, then the listener, then the door, each one even when an earlier stop rejects,
// and then rejects with the first failure.
async function stopAll(opened: Opened, listener: Server<undefined>): Promise<void> {
  const stops = [() => opened.server?.stop(), () => listener.stop(true), () => opened.door?.stop()];
  const failures: unknown[] = [];

  for (const stopOne of stops) {
    try {
      await stopOne();
    } catch (error) {
      failures.push(error);
    }
  }

  if (failures.length > 0) {
    throw failures[0];
  }
}

// The door serves the owner's `auth.*` commands through the CLI, and its OAuth and MCP routes on
// the listener, where the two service clients sign in with their secrets.
async function openDoor(folder: string, origin: string, serveMCP: McpServe): Promise<PublicDoor> {
  const serviceTokensFile = path.join(folder, 'service-tokens.json');

  await Bun.write(
    serviceTokensFile,
    JSON.stringify({
      resource: `${origin}/mcp`,
      clients: {
        'verify-agent': { scopes: ['read', 'write'], secretDigests: [hashSecret(agentSecret)] },
        'verify-reader': { scopes: ['read'], secretDigests: [hashSecret(readerSecret)] },
      },
    }),
  );

  return createPublicDoor({
    publicURL: origin,
    hostname: '127.0.0.1',
    dbPath: path.join(folder, 'auth.db'),
    trustForwardedFrom: [],
    writeSecurityLine: (line) => {
      process.stderr.write(`${line}\n`);
    },
    onSweepError: (error) => {
      process.stderr.write(`the door's sweep failed: ${String(error)}\n`);
    },
    readPeer: () => '127.0.0.1',
    serveMCP,
    serviceTokens: {
      file: serviceTokensFile,
      onReload: (reload) => {
        process.stderr.write(`${JSON.stringify({ event: 'service-tokens', ...reload })}\n`);
      },
    },
  });
}

function hashSecret(secret: string): string {
  return new Bun.CryptoHasher('sha256').update(secret).digest('hex');
}

async function startExample(folder: string, door: PublicDoor): Promise<RunningServer> {
  const declarations = new Map([
    ['@boxxy/reporter-jsonl', path.join(repoRoot, 'plugins/reporter-jsonl/src/index.ts')],
  ]);

  return startServer({
    // The example's code is the repo's own, so the local server accepts its drafts.
    config: { hostname: '127.0.0.1', port: 0, drafts: 'accepted' },
    store: await openSQLiteStore(path.join(folder, 'boxxy.db')),
    bundler: createBunBundler({ plugins: declarations }),
    authDoor: door,

    // the usual rests cost the essay test about 1.5 s of its 5 s budget; a tenth costs about 0.15 s
    loopIntervals: { dispatchMs: 20, sendMs: 100 },

    // A cold evaluator on a loaded host, such as during the pre-push hook, can pass the usual 2000 ms
    // load and 100 ms request limits, which refuses the example deployment or faults its flows.
    evaluatorLimits: { loadMs: 10_000, requestMs: 2000 },

    // the owner's token names each CLI call's caller, and the door's middleware each tool call's
    middleware: [tokenAuth({ tokens: { owner: ownerToken } }), door.middleware],
    plugins: [
      writingServer({
        path: path.join(folder, 'pitches.jsonl'),
        pollMs: 50,
        log: (line) => {
          process.stderr.write(`${line}\n`);
        },
      }),
      workerProcess(
        { root: path.join(folder, 'processes'), processes: writingProcesses },
        { clock: systemClock, spawn: startSpawn, gitEnv: process.env },
      ),
      reporterJsonl({ path: path.join(folder, 'reports.jsonl') }),
      sinkJsonl({ path: path.join(folder, 'record.jsonl') }),
    ],
  });
}

async function putExample(url: string): Promise<void> {
  const files = await readExampleFiles();

  // the put is setup, so it runs the CLI in this process
  const put = await runBoxxyInProcess(url, [
    'versions',
    'put',
    '--commit',
    'example',
    '--files',
    JSON.stringify(files),
  ]);

  if (put.exitCode !== 0) {
    throw new Error(`the put of the example deployment failed: ${put.stderr}`);
  }
}

// the deployment's source files, path to text, without its tests
async function readExampleFiles(): Promise<Record<string, string>> {
  const paths = await Array.fromAsync(new Bun.Glob('**/*.ts').scan({ cwd: exampleFolder }));

  const kept = paths
    .filter((file) => !file.startsWith('node_modules/') && !file.endsWith('.test.ts'))
    .toSorted();

  const texts = await Promise.all(
    kept.map(async (file) => {
      const text = await Bun.file(path.join(exampleFolder, file)).text();

      return [file, text] as const;
    }),
  );

  return Object.fromEntries(texts);
}
