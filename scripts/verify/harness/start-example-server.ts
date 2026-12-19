import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { systemClock } from '@zgeoff/std';
import { createPublicDoor } from '../../../adapters/auth-oauth/src/index.ts';
import { startSpawn } from '../../../adapters/spawn-subprocess/src/index.ts';
import {
  createBunBundler,
  openSQLiteStore,
  tokenAuth,
} from '../../../apps/server/src/adapters/index.ts';
import { startServer } from '../../../apps/server/src/index.ts';
import {
  writingProcesses,
  writingServer,
} from '../../../examples/deployment/src/writing/server/index.ts';
import { reporterJsonl } from '../../../plugins/reporter-jsonl/src/server/index.ts';
import { sinkJsonl } from '../../../plugins/sink-jsonl/src/server/index.ts';
import { workerProcess } from '../../../plugins/worker-process/src/server/index.ts';
import { exampleFolder, ownerToken, repoRoot } from './constants.ts';
import { runBoxxy, spawnCommand } from './run-boxxy.ts';

export interface ExampleServer {
  readonly url: string;
  readonly stop: () => Promise<void>;
}

// A server install of boxxy's own parts and the example's writing plug-in, on localhost, which
// puts the example deployment through the real CLI so the server answers with it live.
export async function startExampleServer(folder: string): Promise<ExampleServer> {
  await mkdir(folder, { recursive: true });

  const recordPath = path.join(folder, 'record.jsonl');
  const reportsPath = path.join(folder, 'reports.jsonl');

  const declarations = new Map([
    ['@boxxy/reporter-jsonl', path.join(repoRoot, 'plugins/reporter-jsonl/src/index.ts')],
  ]);

  // The door's admin serves the owner's `auth.*` commands. The door answers no request here: it holds
  // the authorization database, and the owner reaches it through the CLI only.
  const door = await createPublicDoor({
    publicURL: 'https://boxxy.example',
    hostname: '127.0.0.1',
    dbPath: path.join(folder, 'auth.db'),
    trustForwardedFrom: [],
    writeSecurityLine: () => {},
    onSweepError: (error) => {
      throw error;
    },
    readPeer: () => '127.0.0.1',
    serveMCP: () =>
      Promise.resolve(new Response('The local server serves no MCP.', { status: 404 })),
  });

  const server = await startServer({
    // The example's code is the repo's own, so the local server accepts its drafts.
    config: { hostname: '127.0.0.1', port: 0, drafts: 'accepted' },
    store: await openSQLiteStore(path.join(folder, 'boxxy.db')),
    bundler: createBunBundler({ plugins: declarations }),
    authDoor: door,

    // the usual rests cost the essay test about 1.5 s of its 5 s budget; a tenth costs about 0.15 s
    loopIntervals: { dispatchMs: 20, sendMs: 100 },
    middleware: [tokenAuth({ tokens: { owner: ownerToken } })],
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
      reporterJsonl({ path: reportsPath }),
      sinkJsonl({ path: recordPath }),
    ],
  });

  const files = await readExampleFiles();

  const put = await runBoxxy(spawnCommand, server.url, [
    'versions',
    'put',
    '--commit',
    'example',
    '--files',
    JSON.stringify(files),
  ]);

  const stop = async (): Promise<void> => {
    await server.stop();
    await door.stop();
  };

  if (put.exitCode !== 0) {
    await stop();

    throw new Error(`the put of the example deployment failed: ${put.stderr}`);
  }

  return { url: server.url, stop };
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
