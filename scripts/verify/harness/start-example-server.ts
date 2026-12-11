import { mkdir } from 'node:fs/promises';
import path from 'node:path';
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

  // the record, one fact per line, which the JSONL sink writes
  readonly recordPath: string;

  // each report and bound fact, one per line, which the JSONL reporter writes
  readonly reportsPath: string;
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

  const server = await startServer({
    config: { hostname: '127.0.0.1', port: 0 },
    store: await openSQLiteStore(path.join(folder, 'boxxy.db')),
    bundler: createBunBundler({ plugins: declarations }),
    middleware: [tokenAuth({ tokens: { owner: ownerToken } })],
    plugins: [
      writingServer(),
      workerProcess({ root: path.join(folder, 'processes'), processes: writingProcesses }),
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

  if (put.exitCode !== 0) {
    await server.stop();

    throw new Error(`the put of the example deployment failed: ${put.stderr}`);
  }

  return { url: server.url, recordPath, reportsPath, stop: server.stop };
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
